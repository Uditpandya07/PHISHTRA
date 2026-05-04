/**
 * PhishGuard Android Application class.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 11: ScannerService
 *
 * Responsibilities:
 * - Initialise the Room database singleton
 * - Initialise the Rust native scanner library
 * - Provide application-level dependency access
 * - No telemetry, analytics, or crash-reporting initialisation
 */
package com.phishguard

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.phishguard.data.AppDatabase
import com.phishguard.scanner.AppMonitoringSyncManager
import com.phishguard.scanner.CrashHandler
import com.phishguard.scanner.PauseMonitoringNotificationManager
import com.phishguard.scanner.RustBridge
import com.phishguard.scanner.ScannerService
import com.phishguard.scanner.ScreenContentPrivacyManager

class PhishGuardApp : Application() {

    /** Application-scoped Room database instance. */
    lateinit var database: AppDatabase
        private set

    /** Application-scoped scanner service. */
    lateinit var scannerService: ScannerService
        private set

    /** Application-scoped app monitoring sync manager (S15-T4). */
    lateinit var appMonitoringSyncManager: AppMonitoringSyncManager
        private set

    /** Application-scoped pause monitoring notification manager (S15-T4). */
    lateinit var pauseMonitoringNotificationManager: PauseMonitoringNotificationManager
        private set

    /** Application-scoped screen content privacy manager (S15-T7). */
    lateinit var screenContentPrivacyManager: ScreenContentPrivacyManager
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this

        // ── Initialise Room database ────────────────────────────────────────
        database = AppDatabase.create(this)

        // ── Initialise scanner service ───────────────────────────────────────
        scannerService = ScannerService(database)

        // ── Initialise Rust native scanner ───────────────────────────────────
        RustBridge.initScanner()

        // ── Install local crash handler (S14-T5) ─────────────────────────────
        CrashHandler.install(this)

        // ── Initialise monitoring managers (S15-T4) ──────────────────────────
        appMonitoringSyncManager = AppMonitoringSyncManager(this)
        pauseMonitoringNotificationManager = PauseMonitoringNotificationManager(
            this,
            appMonitoringSyncManager
        )

        // ── Initialise screen content privacy manager (S15-T7) ───────────────
        screenContentPrivacyManager = ScreenContentPrivacyManager(this)

        // ── Create notification channels ─────────────────────────────────────
        createNotificationChannels()

        // ── Create warning notification grouping channels (S16-T5) ───────────
        com.phishguard.scanner.WarningNotificationPriorityManager.createNotificationChannels(this)
    }

    /**
     * Create notification channels for warning notifications (S12-T5).
     * Safe to call multiple times — Android ignores duplicate channels.
     */
    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)

            val warningChannel = NotificationChannel(
                CHANNEL_WARNING,
                getString(R.string.notification_channel_warning),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Phishing URL warnings detected by PhishGuard"
                enableVibration(true)
                setShowBadge(true)
            }

            val dangerousChannel = NotificationChannel(
                CHANNEL_DANGEROUS,
                getString(R.string.notification_channel_dangerous),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Critical phishing alerts requiring immediate attention"
                enableVibration(true)
                setShowBadge(true)
            }

            val scanningChannel = NotificationChannel(
                CHANNEL_SCANNING,
                getString(R.string.notification_channel_scanning),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Background URL scanning status"
                setShowBadge(false)
            }

            val accessibilityChannel = NotificationChannel(
                CHANNEL_ACCESSIBILITY,
                getString(R.string.notification_channel_accessibility),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Screen monitoring service status"
                setShowBadge(false)
            }

            val overlayChannel = NotificationChannel(
                CHANNEL_OVERLAY,
                getString(R.string.notification_channel_overlay),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Threat badge overlay service status"
                setShowBadge(false)
            }

            val monitoringStatusChannel = NotificationChannel(
                CHANNEL_MONITORING_STATUS,
                getString(R.string.notification_channel_monitoring_status),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Screen monitoring pause/resume status"
                setShowBadge(false)
                enableVibration(false)
                enableLights(false)
                setSound(null, null)
            }

            val blockedUrlChannel = NotificationChannel(
                CHANNEL_BLOCKED_URL,
                getString(R.string.notification_channel_blocked_url),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Blocked URL warnings — shown when a phishing URL is intercepted before opening"
                enableVibration(true)
                setShowBadge(true)
            }

            manager.createNotificationChannel(warningChannel)
            manager.createNotificationChannel(dangerousChannel)
            manager.createNotificationChannel(scanningChannel)
            manager.createNotificationChannel(accessibilityChannel)
            manager.createNotificationChannel(overlayChannel)
            manager.createNotificationChannel(monitoringStatusChannel)
            manager.createNotificationChannel(blockedUrlChannel)

        }
    }

    companion object {
        /** Notification channel IDs. */
        const val CHANNEL_WARNING = "phishguard_warning"
        const val CHANNEL_DANGEROUS = "phishguard_dangerous"
        const val CHANNEL_SCANNING = "phishguard_scanning"
        const val CHANNEL_ACCESSIBILITY = "phishguard_accessibility"
        const val CHANNEL_OVERLAY = "phishguard_overlay"
        const val CHANNEL_MONITORING_STATUS = "phishguard_monitoring_status"
        const val CHANNEL_BLOCKED_URL = "phishguard_blocked_url"

        /** Global application instance. */
        lateinit var instance: PhishGuardApp
            private set
    }

}
