/**
 * License state constants for PhishGuard Android.
 *
 * Mirrors `crates/pg-license/src/types.rs`.
 *
 * S6_75-T5, T6, T7, T8: License enforcement, activation, regeneration,
 * and UI indicators.
 */
package com.phishguard.license

import com.phishguard.BuildConfig

/** Possible license states for the app. */
enum class LicenseState {
    Unlicensed,
    TrialActive,
    TrialExpired,
    Licensed,
    Expired,
    Invalid;

    fun canScan(): Boolean = this == TrialActive || this == Licensed
    fun isLocked(): Boolean = !canScan()

    fun displayLabel(): String = when (this) {
        Unlicensed -> "Unlicensed"
        TrialActive -> "Trial Active"
        TrialExpired -> "Trial Expired"
        Licensed -> "Licensed"
        Expired -> "Expired"
        Invalid -> "Invalid"
    }
}

/**
 * Result of a license validation call.
 */
data class LicenseValidationResult(
    val state: LicenseState,
    val daysRemaining: Int,
    val productTier: String?,
    val message: String
)

/**
 * Result of a license activation call.
 */
data class ActivationResult(
    val success: Boolean,
    val licenseKey: String,
    val productTier: String,
    val state: LicenseState,
    val daysRemaining: Int,
    val message: String
)

/**
 * Result of a license regeneration call.
 */
data class RegenerateResult(
    val success: Boolean,
    val newLicenseKey: String?,
    val message: String
)

/** Default TTL for cached validation (1 hour in milliseconds). */
const val CACHE_TTL_MS = 60L * 60 * 1000

/** Default trial duration in days. */
const val TRIAL_DURATION_DAYS = 30

/** Licensing service base URL. */
val LICENSING_SERVICE_URL = BuildConfig.LICENSING_SERVICE_URL

/** Shared preferences keys for license data. */
object LicensePrefsKeys {
    const val LICENSE_KEY = "phishguard_license_key"
    const val CACHED_STATE = "phishguard_cached_state"
    const val CACHED_RESULT_JSON = "phishguard_cached_result_json"
    const val CACHE_TIMESTAMP = "phishguard_cache_timestamp"
    const val DEVICE_FINGERPRINT = "phishguard_device_fingerprint"
    const val TRIAL_START_TIMESTAMP = "phishguard_trial_start_timestamp"
    const val TRIAL_TOKEN = "phishguard_trial_token"
    const val TRIAL_START_SIG = "phishguard_trial_start_sig"
    const val TRIAL_HMAC_KEY = "phishguard_trial_hmac_key"
    const val TRIAL_STARTED = "phishguard_trial_started"
}
