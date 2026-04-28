/**
 * License client for PhishGuard Android.
 *
 * S6_75-T5: Trial enforcement gate
 * S6_75-T6: Activation flow
 * S6_75-T7: Regeneration flow
 * S6_75-T8: License state indicators
 */
package com.phishguard.license

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * Manages license validation, activation, regeneration, local caching,
 * device fingerprinting, and 30-day trial enforcement for Android.
 */
class LicenseClient(private val context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("phishguard_license", Context.MODE_PRIVATE)

    // ── Device Fingerprint ──────────────────────────────────────────────────

    /**
     * Gets or creates a stable device fingerprint.
     * Uses Android ID hashed with a random UUID for privacy.
     */
    fun getOrCreateDeviceFingerprint(): String {
        var fp = prefs.getString(LicensePrefsKeys.DEVICE_FINGERPRINT, null)
        if (fp == null) {
            val androidId = Settings.Secure.getString(
                context.contentResolver, Settings.Secure.ANDROID_ID
            ) ?: UUID.randomUUID().toString()
            fp = UUID.randomUUID().toString() + "-" + androidId.hashCode()
            prefs.edit().putString(LicensePrefsKeys.DEVICE_FINGERPRINT, fp).apply()
        }
        return fp
    }

    // ── Cache ───────────────────────────────────────────────────────────────

    fun getCachedResult(): LicenseValidationResult? {
        val resultJson = prefs.getString(LicensePrefsKeys.CACHED_RESULT_JSON, null) ?: return null
        val timestamp = prefs.getLong(LicensePrefsKeys.CACHE_TIMESTAMP, 0L)
        if (System.currentTimeMillis() - timestamp > CACHE_TTL_MS) {
            clearCache()
            return null
        }
        return parseValidationResult(resultJson)
    }

    fun setCachedResult(result: LicenseValidationResult) {
        prefs.edit()
            .putString(LicensePrefsKeys.CACHED_RESULT_JSON, serializeValidationResult(result))
            .putLong(LicensePrefsKeys.CACHE_TIMESTAMP, System.currentTimeMillis())
            .apply()
    }

    fun clearCache() {
        prefs.edit()
            .remove(LicensePrefsKeys.CACHED_RESULT_JSON)
            .remove(LicensePrefsKeys.CACHE_TIMESTAMP)
            .apply()
    }

    // ── Stored License Key ──────────────────────────────────────────────────

    fun getStoredLicenseKey(): String? = prefs.getString(LicensePrefsKeys.LICENSE_KEY, null)

    fun setStoredLicenseKey(key: String) {
        prefs.edit().putString(LicensePrefsKeys.LICENSE_KEY, key).apply()
    }

    fun removeStoredLicenseKey() {
        prefs.edit().remove(LicensePrefsKeys.LICENSE_KEY).apply()
    }

    // ── Trial State ─────────────────────────────────────────────────────────

    fun checkTrialState(): LicenseValidationResult {
        var trialStart = prefs.getLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, 0L)
        if (trialStart == 0L) {
            trialStart = System.currentTimeMillis()
            prefs.edit().putLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, trialStart).apply()
        }

        val elapsedDays = (System.currentTimeMillis() - trialStart) / (24 * 60 * 60 * 1000.0)
        if (elapsedDays >= TRIAL_DURATION_DAYS) {
            return LicenseValidationResult(
                state = LicenseState.TrialExpired,
                daysRemaining = 0,
                productTier = null,
                message = "Your 30-day free trial has ended. Please purchase a license to continue using PhishGuard."
            )
        }

        val daysRemaining = (TRIAL_DURATION_DAYS - elapsedDays).toInt()
        return LicenseValidationResult(
            state = LicenseState.TrialActive,
            daysRemaining = daysRemaining.coerceAtLeast(0),
            productTier = null,
            message = "You have $daysRemaining day(s) remaining in your free trial."
        )
    }

    // ── HTTP helpers ────────────────────────────────────────────────────────

    private suspend fun apiPost(path: String, body: JSONObject): JSONObject =
        withContext(Dispatchers.IO) {
            val url = URL("$LICENSING_SERVICE_URL$path")
            val conn = url.openConnection() as HttpURLConnection
            try {
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json")
                conn.connectTimeout = 15_000
                conn.readTimeout = 15_000
                conn.doOutput = true

                conn.outputStream.use { os ->
                    os.write(body.toString().toByteArray())
                }

                val responseCode = conn.responseCode
                val responseStr = if (responseCode in 200..299) {
                    conn.inputStream.bufferedReader().readText()
                } else {
                    conn.errorStream?.bufferedReader()?.readText() ?: "Unknown error"
                }

                if (responseCode !in 200..299) {
                    throw RuntimeException("Licensing service returned $responseCode: $responseStr")
                }

                JSONObject(responseStr)
            } finally {
                conn.disconnect()
            }
        }

    // ── Validation ──────────────────────────────────────────────────────────

    suspend fun validateLicense(licenseKey: String? = null): LicenseValidationResult {
        // Fast path: check cache
        getCachedResult()?.let { return it }

        val key = licenseKey ?: getStoredLicenseKey()
        if (key == null) return checkTrialState()

        // Slow path: contact licensing service
        try {
            val fp = getOrCreateDeviceFingerprint()
            val body = JSONObject().apply {
                put("license_key", key)
                put("device_fingerprint", fp)
            }
            val json = apiPost("/api/v1/licenses/validate", body)
            val result = parseValidationResult(json)
            setCachedResult(result)
            return result
        } catch (e: Exception) {
            // Fall back to stale cache or trial
            val staleJson = prefs.getString(LicensePrefsKeys.CACHED_RESULT_JSON, null)
            if (staleJson != null) {
                val staleResult = parseValidationResult(staleJson)
                if (staleResult.state == LicenseState.Licensed || staleResult.state == LicenseState.TrialActive) {
                    return staleResult.copy(message = "Offline mode — ${staleResult.message}")
                }
            }
            return checkTrialState()
        }
    }

    // ── Activation ──────────────────────────────────────────────────────────

    suspend fun activateLicense(licenseKey: String, deviceName: String? = null): ActivationResult {
        val fp = getOrCreateDeviceFingerprint()
        val body = JSONObject().apply {
            put("license_key", licenseKey)
            put("device_fingerprint", fp)
            deviceName?.let { put("device_name", it) }
        }

        val json = apiPost("/api/v1/licenses/activate", body)
        val result = ActivationResult(
            success = json.optBoolean("success", false),
            licenseKey = json.optString("license_key", licenseKey),
            productTier = json.optString("product_tier", ""),
            state = parseState(json.optString("state", "invalid")),
            daysRemaining = json.optInt("days_remaining", 0),
            message = json.optString("message", "")
        )

        if (result.success) {
            setStoredLicenseKey(licenseKey)
            setCachedResult(
                LicenseValidationResult(
                    state = result.state,
                    daysRemaining = result.daysRemaining,
                    productTier = result.productTier,
                    message = result.message
                )
            )
        }

        return result
    }

    // ── Regeneration ────────────────────────────────────────────────────────

    suspend fun regenerateLicense(email: String? = null, oldLicenseKey: String? = null): RegenerateResult {
        val body = JSONObject().apply {
            oldLicenseKey?.let { put("license_key", it) }
            email?.let { put("email", it) }
        }

        val json = apiPost("/api/v1/licenses/regenerate", body)
        val result = RegenerateResult(
            success = json.optBoolean("success", false),
            newLicenseKey = json.optString("new_license_key", null),
            message = json.optString("message", "")
        )

        if (result.success && result.newLicenseKey != null) {
            setStoredLicenseKey(result.newLicenseKey)
            clearCache()
        }

        return result
    }

    // ── Enforcement Gate (T5) ───────────────────────────────────────────────

    /**
     * Checks whether the scanner is allowed to run.
     */
    suspend fun checkScanAllowed(): ScanGateResult {
        val result = validateLicense()
        val canScan = result.state.canScan()
        return ScanGateResult(canScan, result.state, result)
    }

    data class ScanGateResult(
        val canScan: Boolean,
        val state: LicenseState,
        val result: LicenseValidationResult
    )

    // ── JSON serialization ──────────────────────────────────────────────────

    private fun parseState(s: String): LicenseState = try {
        LicenseState.valueOf(s.replaceFirstChar { it.uppercase() })
    } catch (_: IllegalArgumentException) {
        LicenseState.Invalid
    }

    private fun parseValidationResult(jsonStr: String): LicenseValidationResult {
        val json = JSONObject(jsonStr)
        return parseValidationResult(json)
    }

    private fun parseValidationResult(json: JSONObject): LicenseValidationResult {
        return LicenseValidationResult(
            state = parseState(json.optString("state", "invalid")),
            daysRemaining = json.optInt("days_remaining", 0),
            productTier = json.optString("product_tier", null),
            message = json.optString("message", "")
        )
    }

    private fun serializeValidationResult(result: LicenseValidationResult): String {
        return JSONObject().apply {
            put("state", result.state.name)
            put("days_remaining", result.daysRemaining)
            put("product_tier", result.productTier ?: JSONObject.NULL)
            put("message", result.message)
        }.toString()
    }
}
