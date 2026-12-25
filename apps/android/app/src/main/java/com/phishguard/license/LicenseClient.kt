/**
 * License client for Phishtra Android.
 *
 * S6_75-T5: Trial enforcement gate
 * S6_75-T6: Activation flow
 * S6_75-T8: License state indicators
 */
package com.phishguard.license

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import android.util.Base64
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Manages license validation, activation, local caching,
 * device fingerprinting, and 30-day trial enforcement for Android.
 */
open class LicenseClient(private val context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("Phishtra_license", Context.MODE_PRIVATE)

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

    // ── User-Friendly Error Message Mapping ──────────────────────────────────

    private val ERROR_MESSAGES = mapOf(
        "License key not found" to "The license key you entered was not found. Please check for typos and try again.",
        "License has expired" to "This license has expired. Please purchase a new one to continue using Phishtra.",
        "License key has been revoked" to "This license has been revoked. Please contact support for assistance.",
        "License key has been regenerated" to "This license key has been replaced. Please use your new key.",
        "Device fingerprint mismatch" to "This license is already activated on another device. Please deactivate it there first, or contact support for help.",
        "Device mismatch" to "This license is already activated on another device. Please deactivate it there first, or contact support for help.",
        "Trial token is invalid" to "Your trial session could not be verified. Please try again or contact support.",
        "Trial token has expired" to "Your free trial has ended. Please purchase a license to continue using Phishtra."
    )

    private val ERROR_MESSAGE_FALLBACK = "An unexpected error occurred. Please try again or contact support if the issue persists."

    private fun mapErrorMessage(rawMessage: String?): String {
        if (rawMessage.isNullOrBlank()) return ERROR_MESSAGE_FALLBACK
        val lowerMessage = rawMessage.lowercase()
        for ((serverKey, friendlyMessage) in ERROR_MESSAGES) {
            if (lowerMessage.contains(serverKey.lowercase())) {
                return friendlyMessage
            }
        }
        return ERROR_MESSAGE_FALLBACK
    }

    // ── HMAC Signature ──────────────────────────────────────────────────────

    private fun getOrCreateHmacKey(): String {
        var key = prefs.getString(LicensePrefsKeys.TRIAL_HMAC_KEY, null)
        if (key == null) {
            val keyBytes = ByteArray(32)
            SecureRandom().nextBytes(keyBytes)
            key = Base64.encodeToString(keyBytes, Base64.NO_WRAP).trim()
            prefs.edit().putString(LicensePrefsKeys.TRIAL_HMAC_KEY, key).apply()
        }
        return key
    }

    private fun hmacSign(data: String, base64Key: String): String {
        val keyBytes = Base64.decode(base64Key, Base64.NO_WRAP)
        val keySpec = SecretKeySpec(keyBytes, "HmacSHA256")
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(keySpec)
        val signatureBytes = mac.doFinal(data.toByteArray(Charsets.UTF_8))
        return signatureBytes.joinToString("") { String.format("%02x", it) }
    }

    private fun setSignedTrialStart(timestamp: Long) {
        val hmacKey = getOrCreateHmacKey()
        val signature = hmacSign(timestamp.toString(), hmacKey)
        prefs.edit()
            .putLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, timestamp)
            .putString(LicensePrefsKeys.TRIAL_START_SIG, signature)
            .apply()
    }

    private fun getVerifiedTrialStart(): Long? {
        val timestamp = prefs.getLong(LicensePrefsKeys.TRIAL_START_TIMESTAMP, 0L)
        val signature = prefs.getString(LicensePrefsKeys.TRIAL_START_SIG, null)
        if (timestamp == 0L || signature == null) return null

        return try {
            val hmacKey = getOrCreateHmacKey()
            val expectedSig = hmacSign(timestamp.toString(), hmacKey)
            if (signature == expectedSig) {
                timestamp
            } else {
                Log.w("LicenseClient", "Trial start timestamp HMAC mismatch — possible tampering detected")
                null
            }
        } catch (e: Exception) {
            null
        }
    }

    // ── Trial Fallback ──────────────────────────────────────────────────────

    private fun checkLocalTrialFallback(): LicenseValidationResult {
        val wasEverStarted = prefs.getBoolean(LicensePrefsKeys.TRIAL_STARTED, false)
        val trialStart = getVerifiedTrialStart()

        if (trialStart == null) {
            if (wasEverStarted) {
                return LicenseValidationResult(
                    state = LicenseState.TrialExpired,
                    daysRemaining = 0,
                    productTier = null,
                    message = "Your 30-day free trial has ended. Please connect to the internet and purchase a license to continue using Phishtra."
                )
            }

            val now = System.currentTimeMillis()
            setSignedTrialStart(now)
            prefs.edit().putBoolean(LicensePrefsKeys.TRIAL_STARTED, true).apply()

            return LicenseValidationResult(
                state = LicenseState.TrialActive,
                daysRemaining = TRIAL_DURATION_DAYS,
                productTier = null,
                message = "Offline mode — You have $TRIAL_DURATION_DAYS day(s) remaining in your free trial."
            )
        }

        if (!wasEverStarted) {
            prefs.edit().putBoolean(LicensePrefsKeys.TRIAL_STARTED, true).apply()
        }

        val elapsedMs = System.currentTimeMillis() - trialStart
        val elapsedDays = elapsedMs / (24 * 60 * 60 * 1000.0)

        if (elapsedDays >= TRIAL_DURATION_DAYS) {
            return LicenseValidationResult(
                state = LicenseState.TrialExpired,
                daysRemaining = 0,
                productTier = null,
                message = "Your 30-day free trial has ended. Please connect to the internet and purchase a license to continue using Phishtra."
            )
        }

        val daysRemaining = kotlin.math.ceil(TRIAL_DURATION_DAYS - elapsedDays).toInt()
        return LicenseValidationResult(
            state = LicenseState.TrialActive,
            daysRemaining = daysRemaining.coerceAtLeast(0),
            productTier = null,
            message = "Offline mode — You have $daysRemaining day(s) remaining in your free trial."
        )
    }

    // ── Trial State ─────────────────────────────────────────────────────────

    suspend fun checkTrialState(): LicenseValidationResult {
        val storedKey = getStoredLicenseKey()
        if (storedKey != null) {
            return LicenseValidationResult(
                state = LicenseState.Licensed,
                daysRemaining = 0,
                productTier = null,
                message = "License key is configured."
            )
        }

        val fp = getOrCreateDeviceFingerprint()
        val trialToken = prefs.getString(LicensePrefsKeys.TRIAL_TOKEN, null)

        if (trialToken != null) {
            try {
                val body = JSONObject().apply {
                    put("trial_token", trialToken)
                    put("device_fingerprint", fp)
                }
                val response = apiPost("/api/v1/trials/validate", body)
                val stateStr = response.optString("state", "")
                val daysRemaining = response.optInt("days_remaining", 0)

                if (stateStr == "trial_expired") {
                    return LicenseValidationResult(
                        state = LicenseState.TrialExpired,
                        daysRemaining = 0,
                        productTier = null,
                        message = response.optString("message", "Your 30-day free trial has ended. Please purchase a license to continue using Phishtra.")
                    )
                }

                return LicenseValidationResult(
                    state = LicenseState.TrialActive,
                    daysRemaining = daysRemaining.coerceAtLeast(0),
                    productTier = null,
                    message = "You have $daysRemaining day(s) remaining in your free trial."
                )
            } catch (e: Exception) {
                Log.w("LicenseClient", "Server trial validation failed, falling back to local: ${e.message}")
                return checkLocalTrialFallback()
            }
        } else {
            try {
                val body = JSONObject().apply {
                    put("device_fingerprint", fp)
                }
                val response = apiPost("/api/v1/trials/start", body)
                val token = response.getString("trial_token")
                val daysRemaining = response.getInt("days_remaining")

                prefs.edit().putString(LicensePrefsKeys.TRIAL_TOKEN, token).apply()
                setSignedTrialStart(System.currentTimeMillis())
                prefs.edit().putBoolean(LicensePrefsKeys.TRIAL_STARTED, true).apply()

                return LicenseValidationResult(
                    state = LicenseState.TrialActive,
                    daysRemaining = daysRemaining.coerceAtLeast(0),
                    productTier = null,
                    message = "You have $daysRemaining day(s) remaining in your free trial."
                )
            } catch (e: Exception) {
                Log.w("LicenseClient", "Server trial start failed, falling back to local: ${e.message}")
                return checkLocalTrialFallback()
            }
        }
    }

    // ── HTTP helpers ────────────────────────────────────────────────────────

    internal open suspend fun apiPost(path: String, body: JSONObject): JSONObject =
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
                    var detail = "Unknown error"
                    try {
                        val errorJson = JSONObject(responseStr)
                        if (errorJson.has("detail")) {
                            detail = errorJson.getString("detail")
                        } else if (errorJson.has("message")) {
                            detail = errorJson.getString("message")
                        }
                    } catch (_: Exception) {
                        detail = responseStr
                    }
                    throw RuntimeException(detail)
                }

                JSONObject(responseStr)
            } finally {
                conn.disconnect()
            }
        }

    // ── Validation ──────────────────────────────────────────────────────────

    suspend fun validateLicense(licenseKey: String? = null): LicenseValidationResult {
        val cached = getCachedResult()
        if (cached != null && cached.state.canScan()) return cached
        // A license that was refused may have been paid since, so ask again.

        val key = licenseKey ?: getStoredLicenseKey()
        if (key == null) return checkTrialState()

        try {
            val fp = getOrCreateDeviceFingerprint()
            val body = JSONObject().apply {
                put("license_key", key)
                put("device_fingerprint", fp)
            }
            val result = parseServerAnswer(apiPost("/api/v1/licenses/validate", body))
            setCachedResult(result)
            return result
        } catch (e: Exception) {
            if (cached != null) return cached
            val staleJson = prefs.getString(LicensePrefsKeys.CACHED_RESULT_JSON, null)
            if (staleJson != null) {
                val staleResult = parseValidationResult(staleJson)
                if (staleResult.state == LicenseState.Licensed || staleResult.state == LicenseState.TrialActive) {
                    return staleResult.copy(message = "Offline mode — ${mapErrorMessage(staleResult.message)}")
                }
            }
            return checkTrialState()
        }
    }

    // ── Activation ──────────────────────────────────────────────────────────

    suspend fun activateLicense(enteredKey: String, deviceName: String? = null): ActivationResult {
        val licenseKey = enteredKey.trim()
        val fp = getOrCreateDeviceFingerprint()
        val body = JSONObject().apply {
            put("license_key", licenseKey)
            put("device_fingerprint", fp)
            deviceName?.let { put("device_name", it) }
        }

        try {
            val json = apiPost("/api/v1/licenses/activate", body)
            if (!json.optBoolean("success", false)) {
                throw RuntimeException(json.optString("message", ""))
            }

            setStoredLicenseKey(licenseKey)
            clearCache()
            // Activation also succeeds for a license that has run out, so check the license itself.
            val license = validateLicense()
            return ActivationResult(
                success = true,
                licenseKey = licenseKey,
                productTier = license.productTier.orEmpty(),
                state = license.state,
                daysRemaining = license.daysRemaining,
                message = license.message
            )
        } catch (e: Exception) {
            val mappedMsg = mapErrorMessage(e.message)
            return ActivationResult(
                success = false,
                licenseKey = licenseKey,
                productTier = "",
                state = LicenseState.Invalid,
                daysRemaining = 0,
                message = mappedMsg
            )
        }
    }

    // ── Enforcement Gate (T5) ───────────────────────────────────────────────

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

    /**
     * Reads the server's answer about a license, by the same rules as `crates/pg-license`.
     * The answer's own "state" uses other words than this app ("active", "expiring_soon", ...).
     */
    private fun parseServerAnswer(json: JSONObject): LicenseValidationResult {
        val message = json.optString("message", "")
        val daysRemaining = json.optInt("days_remaining", 0)
        val isTrial = json.optString("plan_tier") == TRIAL_PLAN && daysRemaining < NEVER_ENDS_DAYS
        val state = when {
            json.optBoolean("valid", false) ->
                if (isTrial) LicenseState.TrialActive else LicenseState.Licensed
            // An unknown key is also reported as "expired".
            json.optString("status") == "expired" && !message.contains("not found") ->
                LicenseState.Expired
            else -> LicenseState.Invalid
        }
        return LicenseValidationResult(
            state = state,
            daysRemaining = daysRemaining,
            productTier = if (json.isNull("product_tier")) null else json.getString("product_tier"),
            message = if (state.canScan()) message else mapErrorMessage(message)
        )
    }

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
