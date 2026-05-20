package com.phishguard.license

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class LicenseClientTest {

    private lateinit var context: Context
    private lateinit var client: TestLicenseClient

    class TestLicenseClient(context: Context) : LicenseClient(context) {
        var mockResponse: JSONObject? = null
        var mockErrorResponse: String? = null
        var mockException: Exception? = null
        val apiRequests = mutableListOf<Pair<String, JSONObject>>()

        override suspend fun apiPost(path: String, body: JSONObject): JSONObject {
            apiRequests.add(path to body)
            mockException?.let { throw it }
            mockErrorResponse?.let { throw RuntimeException(it) }
            return mockResponse ?: JSONObject()
        }
    }

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        client = TestLicenseClient(context)
        // Clear prefs before each test
        context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test
    fun `test offline fallback starting a new trial`() = runBlocking {
        // Force offline by throwing exception in network call
        client.mockException = RuntimeException("Connection timeout")

        val result = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, result.state)
        assertEquals(30, result.daysRemaining)
        assertTrue(result.message.contains("Offline mode"))

        // Check preference state
        val prefs = context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)
        assertTrue(prefs.getBoolean(LicensePrefsKeys.TRIAL_STARTED, false))
        assertTrue(prefs.getLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, 0L) > 0L)
        assertNotNull(prefs.getString(LicensePrefsKeys.TRIAL_START_SIG, null))
    }

    @Test
    fun `test offline validation is successful with valid signature`() = runBlocking {
        // Initialize an active local trial
        client.mockException = RuntimeException("Offline")

        // First check starts the local trial and signs it
        val initial = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, initial.state)

        // Subsequent check validates the signature offline
        val second = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, second.state)
        assertTrue(second.message.contains("Offline mode"))
    }

    @Test
    fun `test tampering detection with modified timestamp`() = runBlocking {
        // Start trial offline
        client.mockException = RuntimeException("Offline")
        val initial = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, initial.state)

        // Artificially modify the timestamp without updating signature (tampering)
        val prefs = context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)
        prefs.edit().putLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, 1000L).apply()

        // Check state - should fail verification and return TrialExpired
        val result = client.checkTrialState()
        assertEquals(LicenseState.TrialExpired, result.state)
        assertTrue(result.message.contains("trial has ended"))
    }

    @Test
    fun `test server trial start success`() = runBlocking {
        val mockToken = UUID.randomUUID().toString()
        client.mockResponse = JSONObject().apply {
            put("trial_token", mockToken)
            put("days_remaining", 25)
        }

        val result = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, result.state)
        assertEquals(25, result.daysRemaining)
        assertFalse(result.message.contains("Offline mode"))

        val prefs = context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)
        assertEquals(mockToken, prefs.getString(LicensePrefsKeys.TRIAL_TOKEN, null))
        assertTrue(prefs.getBoolean(LicensePrefsKeys.TRIAL_STARTED, false))
    }

    @Test
    fun `test server trial validation success`() = runBlocking {
        val prefs = context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)
        prefs.edit().putString(LicensePrefsKeys.TRIAL_TOKEN, "existing-token").apply()

        client.mockResponse = JSONObject().apply {
            put("state", "trial_active")
            put("days_remaining", 14)
        }

        val result = client.checkTrialState()
        assertEquals(LicenseState.TrialActive, result.state)
        assertEquals(14, result.daysRemaining)
        assertEquals("/api/v1/trials/validate", client.apiRequests.last().first)
    }

    @Test
    fun `test server trial validation expired`() = runBlocking {
        val prefs = context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)
        prefs.edit().putString(LicensePrefsKeys.TRIAL_TOKEN, "existing-token").apply()

        client.mockResponse = JSONObject().apply {
            put("state", "trial_expired")
            put("days_remaining", 0)
            put("message", "Trial has expired")
        }

        val result = client.checkTrialState()
        assertEquals(LicenseState.TrialExpired, result.state)
        assertEquals(0, result.daysRemaining)
    }

    @Test
    fun `test activation success`() = runBlocking {
        client.mockResponse = JSONObject().apply {
            put("success", true)
            put("license_key", "valid-key")
            put("product_tier", "premium")
            put("state", "Licensed")
            put("days_remaining", 365)
            put("message", "License is valid")
        }

        val result = client.activateLicense("valid-key")
        assertTrue(result.success)
        assertEquals(LicenseState.Licensed, result.state)
        assertEquals(365, result.daysRemaining)
        assertEquals("valid-key", client.getStoredLicenseKey())
    }

    @Test
    fun `test activation error mapping`() = runBlocking {
        // Raw server message for device mismatch
        client.mockErrorResponse = "Device fingerprint mismatch — license is bound to another device"

        val result = client.activateLicense("mismatched-key")
        assertFalse(result.success)
        assertEquals(LicenseState.Invalid, result.state)
        assertTrue(result.message.contains("already activated on another device"))
    }

    @Test
    fun `test error mapping matches various cases`() = runBlocking {
        client.mockErrorResponse = "License key not found"
        var result = client.activateLicense("bad-key")
        assertTrue(result.message.contains("check for typos"))

        client.mockErrorResponse = "License has expired"
        result = client.activateLicense("expired-key")
        assertTrue(result.message.contains("expired"))
    }
}
