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

    // Answers as the licensing service sends them: ActivateLicenseResponse and
    // ValidateLicenseResponse in backend/licensing-service/src/schemas.py

    private fun serverSaysActivated(success: Boolean, status: String, state: String, message: String) {
        client.mockAnswers["/api/v1/licenses/activate"] = JSONObject(
            """{"success":$success,"license_key":"a-key","product_tier":"android","plan_tier":"pro_shield",
                "max_devices":5,"active_devices":1,"status":"$status","days_remaining":0,
                "trial_state":"$state","message":"$message","state":"$state"}"""
        )
    }

    private fun serverSaysValid(state: String, days: Int, plan: String = "pro_shield") {
        client.mockAnswers["/api/v1/licenses/validate"] = JSONObject(
            """{"valid":true,"status":"active","product_tier":"android","plan_tier":"$plan",
                "max_devices":5,"active_devices":1,"days_remaining":$days,
                "trial_state":"$state","message":"License is valid","state":"$state"}"""
        )
    }

    private fun serverRefuses(status: String, message: String) {
        client.mockAnswers["/api/v1/licenses/validate"] = JSONObject(
            """{"valid":false,"status":"$status","product_tier":null,"plan_tier":"developer_trial",
                "max_devices":1,"active_devices":0,"days_remaining":0,
                "trial_state":"unactivated","message":"$message","state":"unactivated"}"""
        )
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
        serverSaysActivated(true, "active", "active", "License activated successfully")
        serverSaysValid("active", 374)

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
        serverSaysActivated(true, "active", "expired", "License already active on this device")
        serverRefuses("expired", "License has expired")

        val result = client.activateLicense("old-key")
        assertEquals(LicenseState.Expired, result.state)
        assertTrue(result.message.contains("has expired"))
        assertFalse(client.checkScanAllowed().canScan)
    }

    @Test
    fun `test new key replaces a license that is about to end`() = runBlocking {
        client.setStoredLicenseKey("old-key")
        serverSaysValid("expiring_soon", 4)
        assertEquals(4, client.checkScanAllowed().result.daysRemaining)

        serverSaysActivated(true, "active", "active", "License activated successfully")
        serverSaysValid("active", 374)
        assertEquals(374, client.activateLicense("new-key").daysRemaining)
    }

    @Test
    fun `test refused activation`() = runBlocking {
        serverSaysActivated(false, "revoked", "locked", "License key has been revoked")

        val result = client.activateLicense("revoked-key")
        assertFalse(result.success)
        assertTrue(result.message.contains("has been revoked"))
        assertNull(client.getStoredLicenseKey())
    }

    @Test
    fun `test valid license unlocks the scanner whatever its state is called`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        // An older server says "expired" on the last day, although the license is still valid.
        for ((state, days) in listOf("active" to 374, "expiring_soon" to 4, "expired" to 0)) {
            serverSaysValid(state, days)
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
    fun `test trial key unlocks the scanner as a trial`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverSaysValid("expiring_soon", 7, plan = "developer_trial")

        val gate = client.checkScanAllowed()
        assertTrue(gate.canScan)
        assertEquals(LicenseState.TrialActive, gate.state)
        assertEquals("License is valid", gate.result.message)
    }

    @Test
    fun `test license without an end is no trial`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverSaysValid("active", 9999, plan = "developer_trial")

        assertEquals(LicenseState.Licensed, client.checkScanAllowed().state)
    }

    @Test
    fun `test refused license locks the scanner and says why`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        val refusals = listOf(
            Triple("expired", "License has expired", "has expired"),
            Triple("expired", "License key not found", "was not found"),
            Triple("revoked", "License key has been revoked", "has been revoked"),
            Triple("regenerated", "License key has been regenerated (old key is invalid)", "has been replaced"),
            Triple("active", "Device fingerprint mismatch — license is bound to another device", "on another device")
        )
        for ((status, message, explanation) in refusals) {
            serverRefuses(status, message)

            val gate = client.checkScanAllowed()
            assertFalse(message, gate.canScan)
            val ranOut = message == "License has expired"
            assertEquals(message, if (ranOut) LicenseState.Expired else LicenseState.Invalid, gate.state)
            assertTrue(gate.result.message, gate.result.message.contains(explanation))
        }
    }

    @Test
    fun `test late payment unlocks the scanner at the next check`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverRefuses("expired", "License has expired")
        assertFalse(client.checkScanAllowed().canScan)

        serverSaysValid("active", 375)
        assertTrue(client.checkScanAllowed().canScan)
    }

    @Test
    fun `test going offline does not lift a refusal`() = runBlocking {
        client.setStoredLicenseKey("a-key")
        serverRefuses("revoked", "License key has been revoked")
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
