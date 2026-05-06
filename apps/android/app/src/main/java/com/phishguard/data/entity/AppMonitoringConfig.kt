/**
 * Room entity for per-app screen monitoring configuration.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Stores per-app settings for the Accessibility Service screen monitoring:
 * - Whether monitoring is enabled for each app
 * - Whether badge display is enabled for each app
 * - Last scan timestamp for diagnostics
 *
 * # Privacy
 *
 * - Only package names and configuration flags are stored.
 * - No screen content, URLs, or user data is stored in this table.
 * - App uninstallation triggers automatic cleanup of config entries.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing per-app screen monitoring configuration.
 *
 * Each row represents one app's monitoring settings.
 * The `packageName` column is unique and serves as the primary identifier.
 *
 * @property id Auto-generated primary key.
 * @property packageName The Android package name of the app (e.g., "com.whatsapp").
 * @property appDisplayName The user-friendly display name of the app.
 * @property monitoringEnabled Whether screen monitoring is enabled for this app.
 *                             Default: true for non-system apps.
 * @property badgeDisplayEnabled Whether threat badge overlay is enabled for this app.
 *                               Default: true.
 * @property isSensitiveApp Whether this app was auto-detected as a sensitive app
 *                          (banking, password manager, payment, etc.).
 *                          Sensitive apps are auto-excluded from monitoring.
 * @property isSystemApp Whether this is a system app (pre-installed).
 *                        System apps are disabled by default.
 * @property isRecommended Whether this app is in the "Recommended Apps" category
 *                         (messaging, social, email apps).
 * @property lastScanTimestamp Timestamp of the last scan performed for this app.
 *                             0 if never scanned. Used for diagnostics only.
 * @property addedAt Timestamp when this config entry was created.
 */
@Entity(
    tableName = "app_monitoring_config",
    indices = [
        Index(value = ["package_name"], unique = true),
        Index(value = ["monitoring_enabled"]),
        Index(value = ["is_sensitive_app"]),
        Index(value = ["is_recommended"])
    ]
)
data class AppMonitoringConfig(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    @ColumnInfo(name = "package_name")
    val packageName: String,

    @ColumnInfo(name = "app_display_name")
    val appDisplayName: String = "",

    @ColumnInfo(name = "monitoring_enabled")
    val monitoringEnabled: Boolean = true,

    @ColumnInfo(name = "badge_display_enabled")
    val badgeDisplayEnabled: Boolean = true,

    @ColumnInfo(name = "is_sensitive_app")
    val isSensitiveApp: Boolean = false,

    @ColumnInfo(name = "is_system_app")
    val isSystemApp: Boolean = false,

    @ColumnInfo(name = "is_recommended")
    val isRecommended: Boolean = false,

    @ColumnInfo(name = "last_scan_timestamp")
    val lastScanTimestamp: Long = 0L,

    @ColumnInfo(name = "added_at")
    val addedAt: Long = System.currentTimeMillis()
) {
    companion object {
        /** Category labels for UI display. */
        const val CATEGORY_RECOMMENDED = "Recommended Apps"
        const val CATEGORY_SENSITIVE = "Sensitive Apps (Auto-Excluded)"
        const val CATEGORY_SYSTEM = "System Apps"
        const val CATEGORY_OTHER = "Other Apps"

        /**
         * Known recommended app package name patterns.
         * These are messaging, social, and email apps where URL monitoring is most useful.
         */
        val RECOMMENDED_PACKAGE_PATTERNS = listOf(
            "com.whatsapp",
            "com.facebook.orca",
            "com.facebook.katana",
            "com.instagram.android",
            "com.twitter.android",
            "com.snapchat.android",
            "com.tencent.mm",
            "com.tencent.mobileqq",
            "com.skype.raider",
            "com.linkedin.android",
            "com.google.android.apps.messaging",
            "com.google.android.gm",
            "com.android.mms",
            "com.android.messaging",
            "com.microsoft.teams",
            "com.slack",
            "com.discord",
            "com.telegram.messenger",
            "org.telegram.messenger",
            "com.signal",
            "com.google.android.apps.dynamite",
            "com.google.android.apps.tachyon",
            "com.verizon.messaging",
            "com.textra",
            "com.pulse.android",
            "com.myapp.messenger",
            "com.yahoo.mobile.client.android.mail",
            "com.microsoft.office.outlook",
            "com.android.email"
        )

        /**
         * Known sensitive app package name patterns.
         * These are banking, payment, password manager, and authenticator apps
         * that should be auto-excluded from screen monitoring.
         */
        val SENSITIVE_PACKAGE_PATTERNS = listOf(
            // Banking apps
            "com.chase.sig.android",
            "com.usaa",
            "com.wf.wellsfargo",
            "com.bankofamerica",
            "com.citi.citimobile",
            "com.capitalone",
            "com.td",
            "com.bmo",
            "com.rbc",
            "com.scotiabank",
            "com.nationalbank",
            "com.hsbc",
            "com.barclays",
            "com.natwest",
            "com.lloydsbank",
            "com.santander",
            "com.ing",
            "com.db",
            "com.ubs",
            "com.credit.suisse",
            // Indian banking apps
            "com.sbi",
            "com.hdfc",
            "com.icici",
            "com.axis",
            "com.kotak",
            "com.yesbank",
            "com.pnb",
            "com.bob",
            "com.canarabank",
            "com.unionbank",
            // Payment and wallet apps
            "com.google.android.apps.walletnfcrel",
            "com.google.android.apps.wallet",
            "com.paypal",
            "com.paypal.android",
            "com.venmo",
            "com.squareup.cash",
            "com.stripe",
            "com.apple.android",
            "com.samsung.android.spay",
            "com.mastercard",
            "com.visa",
            "com.phonepe",
            "com.paytm",
            "com.google.android.apps.nbu.paisa.user",
            "com.amazon.mShop.android.shopping",
            // Password managers
            "com.lastpass",
            "com.dashlane",
            "com.1password",
            "com.bitwarden",
            "com.keepass",
            "com.enpass",
            "com.nordpass",
            "com.kaspersky.passwordmanager",
            // Authenticator and 2FA apps
            "com.google.android.apps.authenticator2",
            "com.authy",
            "com.duo",
            "com.microsoft.authenticator",
            "com.twofactorauth",
            "com.andotp",
            "com.authenticatorplus",
            // Health and medical apps
            "com.google.android.apps.fitness",
            "com.myfitnesspal",
            "com.fitbit",
            "com.health",
            "com.webmd",
            "com.cvs",
            "com.walgreens",
            // Insurance apps
            "com.geico",
            "com.progressive",
            "com.allstate",
            "com.statefarm",
            "com.nationwide"
        )
    }
}
