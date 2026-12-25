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
        /** Answers for single paths; [mockResponse] is the answer for all others. */
        val mockAnswers = mutableMapOf<String, JSONObject>()
        val apiRequests = mutableListOf<Pair<String, JSONObject>>()

        override suspend fun apiPost(path: String, body: JSONObject): JSONObject {
            apiRequests.add(path to body)
            mockException?.let { throw it }
            mockErrorResponse?.let { throw RuntimeException(it) }
            return mockAnswers[path] ?: mockResponse ?: JSONObject()
        }
    }

    // Answers in the words of the licensing service, see
    // backend/licensing-service/src/services/license_service.py

    private fun serverSaysActivated(success: Boolean, state: String, message: String) {
        client.mockAnswers["/api/v1/licenses/activate"] = JSONObject().apply {
            put("success", success)
            put("license_key", "a-key")
            put("product_tier", "android")
            put("state", state)
            put("days_remaining", 0)
            put("message", message)
        }
    }

    private fun serverSaysValid(valid: Boolean, state: String, days: Int, message: String) {
        client.mockAnswers["/api/v1/licenses/validate"] = JSONObject().apply {
            put("valid", valid)
            put("product_tier", if (valid) "android" else JSONObject.NULL)
            put("state", state)
            put("days_remaining", days)
            put("message", message)
        }
    }

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        client = TestLicenseClient(context)
        // Clear prefs before each test
        context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE).edit().clear().commit()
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
        val prefs = context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)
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
        val prefs = context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)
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

        val prefs = context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)
        assertEquals(mockToken, prefs.getString(LicensePrefsKeys.TRIAL_TOKEN, null))
        assertTrue(prefs.getBoolean(LicensePrefsKeys.TRIAL_STARTED, false))
    }

    @Test
    fun `test server trial validation success`() = runBlocking {
        val prefs = context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)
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
        val prefs = context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)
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
        serverSaysActivated(true, "active", "License activated successfully")
        serverSaysValid(true, "active", 374, "License is valid")

        val result = client.activateLicense(" valid-key ")
        assertTrue(result.success)
        assertEquals("valid-key", client.apiRequests.first().second.getString("license_key"))
        assertEquals(LicenseState.Licensed, result.state)
        assertEquals(374, result.daysRemaining)
        assertEquals("android", result.productTier)
        assertEquals("License is valid", result.message)
        assertEquals("valid-key", client.getStoredLicenseKey())
        assertTrue(client.checkScanAllowed().canScan)
    }

    @Test
    fun `test activation of a license that has run out`() = runBlocking {
        serverSaysActivated(true, "expired", "License already active on this device")
        serverSaysValid(false, "unactivated", 0, "License has expired")

        val result = client.activateLicense("old-key")
        assertEquals(LicenseState.Expired, result.state)
        assertTrue(result.message.contains("has expired"))
        assertFalse(client.checkScanAllowed().canScan)
    }

    @Test
    fun `test new key replaces a license that is about to end`() = runBlocking {
        client.setStoredLicenseKey("old-key")
        serverSaysValid(true, "expiring_soon", 4, "License is valid")
        assertEquals(4, client.checkScanAllowed().result.daysRemaining)

        serverSaysActivated(true, "active", "License activated successfully")
        serverSaysValid(true, "active", 374, "License is valid")
        assertEquals(374, client.activateLicense("new-key").daysRemaining)
    }

    @Test
    fun `test refused activation`() = runBlocking {
        serverSaysActivated(false, "locked", "License key has been revoked")

        val result = client.activateLicense("revoked-key")
        assertFalse(result.success)
        assertTrue(result.message.contains("has been revoked"))
        assertNull(client.getStoredLicenseKey())
    }

    @Test
    fun `test valid license unlocks the scanner whatever its state is called`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        // The server says "expired" on the last day, although the license is still valid.
        for ((state, days) in listOf("active" to 374, "expiring_soon" to 4, "expired" to 0)) {
            serverSaysValid(true, state, days, "License is valid")
            client.clearCache()
            client.apiRequests.clear()

            repeat(2) {
                val gate = client.checkScanAllowed()
                assertTrue(state, gate.canScan)
                assertEquals(LicenseState.Licensed, gate.state)
                assertEquals(days, gate.result.daysRemaining)
                assertEquals("License is valid", gate.result.message)
            }
            assertEquals("the second answer comes from the cache", 1, client.apiRequests.size)
        }
    }

    @Test
    fun `test refused license locks the scanner and says why`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        val refusals = listOf(
            Triple("License has expired", LicenseState.Expired, "has expired"),
            Triple("License key not found", LicenseState.Invalid, "was not found"),
            Triple("License key has been revoked", LicenseState.Invalid, "has been revoked"),
            Triple("License key has been regenerated (old key is invalid)", LicenseState.Invalid, "has been replaced"),
            Triple("Device fingerprint mismatch — license is bound to another device", LicenseState.Invalid, "on another device")
        )
        for ((message, state, explanation) in refusals) {
            serverSaysValid(false, "unactivated", 0, message)

            val gate = client.checkScanAllowed()
            assertFalse(message, gate.canScan)
            assertEquals(state, gate.state)
            assertTrue(gate.result.message, gate.result.message.contains(explanation))
        }
    }

    @Test
    fun `test late payment unlocks the scanner at the next check`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverSaysValid(false, "unactivated", 0, "License has expired")
        assertFalse(client.checkScanAllowed().canScan)

        serverSaysValid(true, "active", 375, "License is valid")
        assertTrue(client.checkScanAllowed().canScan)
    }

    @Test
    fun `test going offline does not lift a refusal`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverSaysValid(false, "unactivated", 0, "License key has been revoked")
        assertFalse(client.checkScanAllowed().canScan)

        client.mockException = RuntimeException("Offline")
        assertFalse(client.checkScanAllowed().canScan)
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
