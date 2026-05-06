/**
 * Room entity for per-app notification scanning configuration.
 *
 * AGENT_ANDROID — Sprint 16: Per-app notification scanning configuration (S16-T4)
 *
 * Stores per-app settings for the Notification Listener Service:
 * - Whether notification scanning is enabled for each app
 * - Whether warning notifications are enabled for each app
 * - Whether block-before-open is enabled for each app
 * - Last scan timestamp for diagnostics
 *
 * # Privacy
 *
 * - Only package names and configuration flags are stored.
 * - No notification content, URLs, or user data is stored in this table.
 * - App uninstallation triggers automatic cleanup of config entries.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing per-app notification scanning configuration.
 *
 * Each row represents one app's notification scanning settings.
 * The `packageName` column is unique and serves as the primary identifier.
 *
 * @property id Auto-generated primary key.
 * @property packageName The Android package name of the app (e.g., "com.whatsapp").
 * @property appDisplayName The user-friendly display name of the app.
 * @property scanningEnabled Whether notification scanning is enabled for this app.
 *                           Default: true for messaging/social/email apps, false for system apps.
 * @property warningNotificationsEnabled Whether warning notifications are enabled for this app.
 *                                       Default: true.
 * @property blockBeforeOpenEnabled Whether block-before-open is enabled for this app.
 *                                  Default: true.
 * @property isRecommended Whether this app is in the "Recommended Apps" category
 *                         (messaging, social, email apps — most likely to contain URLs).
 * @property isSystemApp Whether this is a system app (pre-installed).
 *                        System apps are disabled by default.
 * @property lastScanTimestamp Timestamp of the last scan performed for this app.
 *                             0 if never scanned. Used for diagnostics only.
 * @property addedAt Timestamp when this config entry was created.
 */
@Entity(
    tableName = "notification_app_config",
    indices = [
        Index(value = ["package_name"], unique = true),
        Index(value = ["scanning_enabled"]),
        Index(value = ["is_recommended"])
    ]
)
data class NotificationAppConfig(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    @ColumnInfo(name = "package_name")
    val packageName: String,

    @ColumnInfo(name = "app_display_name")
    val appDisplayName: String = "",

    @ColumnInfo(name = "scanning_enabled")
    val scanningEnabled: Boolean = true,

    @ColumnInfo(name = "warning_notifications_enabled")
    val warningNotificationsEnabled: Boolean = true,

    @ColumnInfo(name = "block_before_open_enabled")
    val blockBeforeOpenEnabled: Boolean = true,

    @ColumnInfo(name = "is_recommended")
    val isRecommended: Boolean = false,

    @ColumnInfo(name = "is_system_app")
    val isSystemApp: Boolean = false,

    @ColumnInfo(name = "last_scan_timestamp")
    val lastScanTimestamp: Long = 0L,

    @ColumnInfo(name = "added_at")
    val addedAt: Long = System.currentTimeMillis()
) {
    companion object {
        /** Category labels for UI display. */
        const val CATEGORY_RECOMMENDED = "Recommended Apps"
        const val CATEGORY_SYSTEM = "System Apps"
        const val CATEGORY_OTHER = "Other Apps"

        /**
         * Known recommended app package name patterns for notification scanning.
         * These are messaging, social, and email apps where URL detection in
         * notifications is most useful.
         */
        val RECOMMENDED_PACKAGE_PATTERNS = listOf(
            // Encrypted chat apps
            "com.whatsapp",
            "com.whatsapp.w4b",
            "org.thoughtcrime.securesms",
            "org.signal.signal",
            "org.telegram.messenger",
            "org.telegram.plus",
            "com.facebook.orca",
            "com.facebook.mlite",
            // SMS/Messages
            "com.google.android.apps.messaging",
            "com.android.mms",
            "com.android.messaging",
            "com.samsung.android.messaging",
            "com.microsoft.android.smsorganizer",
            // Social media
            "com.facebook.katana",
            "com.instagram.android",
            "com.twitter.android",
            "com.snapchat.android",
            "com.linkedin.android",
            "com.discord",
            "com.slack",
            "com.microsoft.teams",
            // Email
            "com.google.android.gm",
            "com.yahoo.mobile.client.android.mail",
            "com.microsoft.office.outlook",
            "com.android.email",
            // Other messaging
            "com.skype.raider",
            "com.tencent.mm",
            "com.tencent.mobileqq",
            "com.google.android.apps.dynamite",
            "com.google.android.apps.tachyon",
            "com.textra",
            "com.pulse.android"
        )
    }
}
