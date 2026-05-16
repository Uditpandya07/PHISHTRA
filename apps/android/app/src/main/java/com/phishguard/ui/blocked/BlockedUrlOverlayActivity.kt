/**
 * Blocked URL overlay Activity — full-screen warning before phishing URL opens.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 * AGENT_ANDROID — Sprint 4, Task 4.1 (P6): Overlay Enforcement Reliability
 *   - 4.1.1: Full-Screen Intent for Overlay (NotificationCompat.Builder.setFullScreenIntent)
 *   - 4.1.2: Overlay Retry Mechanism with exponential backoff (500ms, 1s, 2s), max 3 retries
 *   - 4.1.3: TYPE_APPLICATION_OVERLAY on Android 11+ for correct window type
 *   - 4.1.4: Browser-Specific Overlay Strategies (Chrome, Firefox, WebView)
 *   - 4.1.5: Notification-Only Fallback when overlay fails after all retries
 * AGENT_ANDROID — Sprint 8, Task 8.2 (P21): Overlay OEM Compatibility & Timing
 *   - 8.2.2: OEM-Specific Overlay Timing (per-OEM launch delays)
 *   - 8.2.3: Background Launch Workaround (Android 12-15 background restrictions)
 *   - 8.2.4: Invisible Warning Detection (detect when overlay is invisible)
 *
 * Displays a full-screen warning overlay when the user taps a notification
 * containing a detected phishing URL. Provides override flow with:
 * - "⚠️ Dangerous URL Blocked" heading
 * - Sender and app information
 * - Explanation of why it's dangerous
 * - Action buttons: Go Back, View Details, Continue Anyway
 * - Checkbox + 5-second cooldown for high/critical risk
 * - Override token with 30-second expiry
 * - Haptic feedback on appearance
 */
package com.phishguard.ui.blocked

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Dangerous
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationCompat
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.NotificationTapInterceptor
import com.phishguard.scanner.OverlayOemAdapter
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job


/**
 * Activity that displays a full-screen warning overlay when a notification
 * containing a detected phishing URL is tapped.
 *
 * This activity is launched by NotificationTapInterceptor when the user taps
 * a notification that contains a detected phishing URL. It shows a warning
 * before the URL can open in the browser.
 *
 * Task 4.1.3 (P6): TYPE_APPLICATION_OVERLAY Support
 * - On Android 11+ (API 30+), uses TYPE_APPLICATION_OVERLAY window type
 * - Ensures SYSTEM_ALERT_WINDOW permission is checked
 * - Falls back to dialog theme if overlay permission is not granted
 *
 * Task 4.1.4 (P6): Browser-Specific Overlay Strategies
 * - Chrome: Custom Tabs interception via FLAG_ACTIVITY_NEW_TASK
 * - Firefox: Standard activity launch with proper task affinity
 * - WebView: App-level interception via intent flags
 */
class BlockedUrlOverlayActivity : ComponentActivity() {

    private lateinit var viewModel: BlockedUrlOverlayViewModel

    companion object {
        private const val TAG = "BlockedUrlOverlay"
        const val EXTRA_LEGACY_BLOCKED_URL = "blocked_url"
        const val EXTRA_LEGACY_EXPLANATION = "explanation"

        /** Intent extra to indicate this is a retry attempt. */
        private const val EXTRA_IS_RETRY = "extra_is_retry"

        /** Intent extra for the retry attempt number. */
        private const val EXTRA_RETRY_ATTEMPT = "extra_retry_attempt"

        // ── Task 4.1.1: Full-Screen Intent Constants ─────────────────────
        /** Notification channel ID for full-screen intent notifications. */
        private const val FSI_CHANNEL_ID = "phishguard_overlay_fsi"

        /** Notification channel name for full-screen intent. */
        private const val FSI_CHANNEL_NAME = "Overlay Full-Screen Alerts"

        /** Notification ID for the full-screen intent notification. */
        const val FSI_NOTIFICATION_ID = 8001

        /** Request code for the full-screen intent pending intent. */
        private const val REQUEST_CODE_FSI = 2001

        // ── Task 4.1.3: Overlay Permission Request ───────────────────────
        /** Request code for SYSTEM_ALERT_WINDOW permission. */
        private const val REQUEST_CODE_SYSTEM_ALERT_WINDOW = 4001

        fun createIntent(
            context: Context,
            detectedUrl: String,
            domain: String = "",
            riskLevel: String = "",
            explanationSummary: String = "",
            sourcePackage: String = "",
            sourceApp: String = "",
            scanResultJson: String = "",
            senderName: String = ""
        ): Intent {
            return Intent(context, BlockedUrlOverlayActivity::class.java).apply {
                putExtra(NotificationTapInterceptor.EXTRA_DETECTED_URL, detectedUrl)
                putExtra(NotificationTapInterceptor.EXTRA_DOMAIN, domain)
                putExtra(NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
                putExtra(NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
                putExtra(NotificationTapInterceptor.EXTRA_SOURCE_PACKAGE, sourcePackage)
                putExtra(NotificationTapInterceptor.EXTRA_SOURCE_APP, sourceApp)
                putExtra(NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, scanResultJson)
                putExtra(NotificationTapInterceptor.EXTRA_SENDER_NAME, senderName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // ── Task 4.1.3: TYPE_APPLICATION_OVERLAY Support ─────────────────
        // On Android 11+ (API 30+), use TYPE_APPLICATION_OVERLAY window type
        // to ensure the overlay appears correctly above other apps.
        configureWindowType()

        // ── Task 4.1.1: Full-Screen Intent ───────────────────────────────
        // Create a high-priority notification with full-screen intent that
        // breaks through DND and lock screen.
        createFullScreenIntentNotification()

        // Initialize ViewModel
        viewModel = ViewModelProvider(
            this,
            BlockedUrlOverlayViewModelFactory(application as PhishGuardApp)
        )[BlockedUrlOverlayViewModel::class.java]

        // Extract data from intent
        val detectedUrl = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_DETECTED_URL)
            ?: intent?.getStringExtra(EXTRA_LEGACY_BLOCKED_URL)
            ?: intent?.getStringExtra("extra_blocked_url")
            ?: ""
        val domain = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_DOMAIN) ?: ""
        val riskLevel = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_RISK_LEVEL) ?: ""
        val explanationSummary = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY)
            ?: intent?.getStringExtra(EXTRA_LEGACY_EXPLANATION)
            ?: ""
        val senderName = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SENDER_NAME) ?: ""
        val sourcePackage = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SOURCE_PACKAGE) ?: ""
        val sourceApp = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SOURCE_APP) ?: ""
        val scanResultJson = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON) ?: ""

        // Initialize ViewModel with data
        viewModel.initialize(
            detectedUrl = detectedUrl,
            domain = domain,
            riskLevel = riskLevel,
            explanationSummary = explanationSummary,
            senderName = senderName,
            sourcePackage = sourcePackage,
            sourceApp = sourceApp,
            scanResultJson = scanResultJson
        )

        // Trigger haptic feedback on appearance
        triggerHapticFeedback()

        // Observe the override state — when the user overrides,
        // add the domain to the allowlist and open the URL in the browser.
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                if (state.hasContinued && state.detectedUrl.isNotBlank()) {
                    lifecycleScope.launch {
                        viewModel.onAllowDomain()
                    }
                    try {
                        val openIntent = Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse(state.detectedUrl)
                        ).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(openIntent)
                    } catch (e: Exception) {
                        android.util.Log.e(TAG, "Failed to open URL after override", e)
                    }
                    finish()
                }
            }
        }

        setContent {
            BlockedUrlOverlayContent(
                viewModel = viewModel,
                onGoBack = {
                    if (sourcePackage.contains("chrome") || sourcePackage.contains("browser") || sourcePackage.contains("firefox") || sourcePackage.contains("edge")) {
                        try {
                            val blankIntent = Intent(Intent.ACTION_VIEW, Uri.parse("about:blank")).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                                setPackage(sourcePackage.ifBlank { "com.android.chrome" })
                            }
                            startActivity(blankIntent)
                        } catch (e: Exception) {
                            try {
                                val homeIntent = Intent(Intent.ACTION_MAIN).apply {
                                    addCategory(Intent.CATEGORY_HOME)
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                startActivity(homeIntent)
                            } catch (e2: Exception) {
                                // Ignore
                            }
                        }
                    }
                    finish()
                },
                onViewDetails = { finish() }
            )
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.3 — TYPE_APPLICATION_OVERLAY Support
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Configure the window type for the overlay activity.
     *
     * On Android 11+ (API 30+), uses TYPE_APPLICATION_OVERLAY window type
     * which is the correct approach for drawing overlays on modern Android.
     * On older Android versions, uses the dialog theme approach.
     *
     * If SYSTEM_ALERT_WINDOW permission is not granted, falls back to the
     * standard dialog theme which still works but may not appear above
     * all apps on Android 11+.
     */
    private fun configureWindowType() {
        window?.let { win ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                // Android 11+ (API 30+): Use TYPE_APPLICATION_OVERLAY
                if (Settings.canDrawOverlays(this)) {
                    win.setType(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY)
                    android.util.Log.d(TAG, "Using TYPE_APPLICATION_OVERLAY window type")
                } else {
                    android.util.Log.w(TAG, "SYSTEM_ALERT_WINDOW not granted, using dialog theme fallback")
                }
            }

            // Common window flags for all Android versions
            win.setFlags(
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
            )
            win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            win.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            win.attributes = win.attributes.apply {
                dimAmount = 0.6f
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                win.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL)
            }
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.1 — Full-Screen Intent for Overlay
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create a high-priority notification with a full-screen intent.
     *
     * Uses NotificationCompat.Builder.setFullScreenIntent() to create a
     * notification that breaks through DND and appears even when the device
     * is locked. The notification is posted and immediately cancelled to
     * prevent notification spam while ensuring the activity is launched.
     */
    private fun createFullScreenIntentNotification() {
        try {
            createFsiNotificationChannel()

            val fullScreenIntent = Intent(this, BlockedUrlOverlayActivity::class.java).apply {
                intent?.extras?.let { putExtras(it) }
                putExtra(EXTRA_IS_RETRY, false)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }

            val fullScreenPendingIntent = PendingIntent.getActivity(
                this,
                REQUEST_CODE_FSI,
                fullScreenIntent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )

            val notification = NotificationCompat.Builder(this, FSI_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ Phishing URL Blocked")
                .setContentText("Tap to view details")
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .build()

            val notificationManager =
                getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.notify(FSI_NOTIFICATION_ID, notification)
            notificationManager.cancel(FSI_NOTIFICATION_ID)

            android.util.Log.d(TAG, "Full-screen intent notification posted and cancelled")
        } catch (e: Exception) {
            android.util.Log.e(TAG, "Failed to create full-screen intent notification", e)
        }
    }

    /**
     * Create the notification channel for full-screen intent notifications.
     */
    private fun createFsiNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        try {
            val channel = NotificationChannel(
                FSI_CHANNEL_ID,
                FSI_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Full-screen alerts for blocked phishing URLs"
                enableVibration(true)
                setShowBadge(true)
                setBypassDnd(true)
            }

            val notificationManager =
                getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.createNotificationChannel(channel)
        } catch (e: Exception) {
            android.util.Log.e(TAG, "Failed to create FSI notification channel", e)
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.2 — Overlay Retry Mechanism Integration
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Attempt to launch the overlay activity with retry support.
     *
     * Called from the VPN service when a domain is blocked.
     * Retries with exponential backoff if the launch fails.
     */
    fun launchWithRetry(
        context: Context,
        intent: Intent,
        viewModel: BlockedUrlOverlayViewModel
    ) {
        try {
            context.startActivity(intent)
            viewModel.resetRetryState()
            android.util.Log.d(TAG, "Overlay activity launched successfully")
        } catch (e: Exception) {
            android.util.Log.w(TAG, "Overlay launch failed: ${e.message}")

            viewModel.onOverlayLaunchFailed(
                errorMessage = e.message ?: "Unknown error",
                onRetry = {
                    try {
                        context.startActivity(intent)
                        viewModel.resetRetryState()
                        android.util.Log.i(TAG, "Overlay retry succeeded")
                    } catch (retryException: Exception) {
                        android.util.Log.w(TAG, "Overlay retry failed: ${retryException.message}")
                        viewModel.onOverlayLaunchFailed(
                            errorMessage = retryException.message ?: "Retry failed",
                            onRetry = {
                                try {
                                    context.startActivity(intent)
                                    viewModel.resetRetryState()
                                    android.util.Log.i(TAG, "Overlay final retry succeeded")
                                } catch (finalException: Exception) {
                                    android.util.Log.e(TAG, "All overlay retries exhausted: ${finalException.message}")
                                    viewModel.postFallbackNotification(context)
                                }
                            },
                            onFallback = {
                                viewModel.postFallbackNotification(context)
                            }
                        )
                    }
                },
                onFallback = {
                    viewModel.postFallbackNotification(context)
                }
            )
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.4 — Browser-Specific Overlay Strategies
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create an intent for launching the overlay activity with browser-specific
     * strategies.
     *
     * Different browsers require different intent flags to ensure the overlay
     * appears correctly on top of the browser content.
     */
    fun createBrowserSpecificIntent(
        context: Context,
        detectedUrl: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        sourceApp: String,
        scanResultJson: String,
        browserPackage: String? = null
    ): Intent {
        val intent = Intent(context, BlockedUrlOverlayActivity::class.java).apply {
            putExtra(NotificationTapInterceptor.EXTRA_DETECTED_URL, detectedUrl)
            putExtra(NotificationTapInterceptor.EXTRA_DOMAIN, domain)
            putExtra(NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
            putExtra(NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
            putExtra(NotificationTapInterceptor.EXTRA_SOURCE_APP, sourceApp)
            putExtra(NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, scanResultJson)

            when {
                // Chrome / Chromium-based browsers
                browserPackage?.contains("chrome") == true ||
                browserPackage?.contains("chromium") == true ||
                browserPackage?.contains("brave") == true ||
                browserPackage?.contains("edge") == true ||
                browserPackage?.contains("vivaldi") == true ||
                browserPackage?.contains("opera") == true -> {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                }
                // Firefox / Gecko-based browsers
                browserPackage?.contains("firefox") == true ||
                browserPackage?.contains("fenix") == true ||
                browserPackage?.contains("focus") == true ||
                browserPackage?.contains("klar") == true -> {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                }
                // Samsung Internet
                browserPackage?.contains("samsung") == true ||
                browserPackage?.contains("sec.android") == true -> {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                }
                // WebView (in-app browsers)
                browserPackage?.contains("webview") == true -> {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                }
                // Default / unknown browser
                else -> {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                    addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                }
            }
        }
        return intent
    }

    /**
     * Trigger haptic feedback on blocked URL overlay appearance.
     */
    private fun triggerHapticFeedback() {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val manager = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                manager.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }

            vibrator.vibrate(
                VibrationEffect.createOneShot(
                    200L,
                    VibrationEffect.DEFAULT_AMPLITUDE
                )
            )
        } catch (e: Exception) {
            // Haptic feedback is non-critical — silently ignore
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.2 — OEM-Specific Overlay Timing
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get the OEM-specific overlay launch delay.
     *
     * Delegates to OverlayOemAdapter to determine the appropriate delay
     * based on the detected device manufacturer.
     *
     * @return The overlay launch delay in milliseconds.
     */
    private fun getOemLaunchDelay(): Long {
        return OverlayOemAdapter.getInstance(this).getOverlayLaunchDelay()
    }

    /**
     * Launch the overlay activity with OEM-specific timing.
     *
     * Applies the OEM-specific launch delay before starting the activity
     * to ensure the overlay appears correctly on different devices.
     *
     * @param intent The intent to launch the overlay activity.
     */
    fun launchWithOemTiming(intent: Intent) {
        val delay = getOemLaunchDelay()
        if (delay > 0) {
            android.util.Log.d(TAG, "Applying OEM launch delay: ${delay}ms")
            lifecycleScope.launch {
                delay(delay)
                try {
                    startActivity(intent)
                } catch (e: Exception) {
                    android.util.Log.e(TAG, "Failed to launch overlay after OEM delay", e)
                }
            }
        } else {
            try {
                startActivity(intent)
            } catch (e: Exception) {
                android.util.Log.e(TAG, "Failed to launch overlay", e)
            }
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.3 — Background Launch Workaround (Android 12-15)
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Apply background launch workaround for the overlay activity.
     *
     * On Android 12-15, background launch restrictions may prevent
     * startActivity() from working from a background service. This method
     * applies the appropriate workaround based on the Android version.
     *
     * Workarounds:
     * - Android 12+: Use full-screen intent notification to bypass restrictions
     * - Android 13+: Use NotificationManager with IMPORTANCE_HIGH
     * - Android 14+: Use full-screen intent with IMPORTANCE_HIGH
     * - Android 15+: Strict background restrictions — full-screen intent required
     *
     * @param intent The intent to launch the overlay activity.
     * @return The modified intent with background launch workaround applied.
     */
    fun applyBackgroundLaunchWorkaround(intent: Intent): Intent {
        val adapter = OverlayOemAdapter.getInstance(this)
        return adapter.applyBackgroundLaunchWorkaround(intent)
    }

    /**
     * Check if the overlay can be launched from the background.
     *
     * @return true if the overlay can be launched from the background.
     */
    fun canLaunchFromBackground(): Boolean {
        return OverlayOemAdapter.getInstance(this).canLaunchActivityFromBackground()
    }

    /**
     * Launch the overlay activity with background launch workaround.
     *
     * On Android 12+, uses the full-screen intent notification approach
     * to bypass background launch restrictions. Falls back to direct
     * launch on older Android versions.
     *
     * @param intent The intent to launch the overlay activity.
     */
    fun launchWithBackgroundWorkaround(intent: Intent) {
        val adapter = OverlayOemAdapter.getInstance(this)

        if (adapter.hasBackgroundLaunchRestrictions()) {
            android.util.Log.d(TAG, "Applying background launch workaround for Android ${Build.VERSION.SDK_INT}")

            // Apply the workaround to the intent
            val modifiedIntent = adapter.applyBackgroundLaunchWorkaround(intent)

            // Use full-screen intent notification to bypass restrictions
            createFullScreenIntentNotification()

            // Attempt to launch with OEM timing
            launchWithOemTiming(modifiedIntent)
        } else {
            // Direct launch on older Android versions
            launchWithOemTiming(intent)
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.4 — Invisible Warning Detection
    // ═══════════════════════════════════════════════════════════════════════

    /** Job for monitoring overlay visibility. */
    private var visibilityMonitorJob: Job? = null

    /**
     * Start monitoring the overlay visibility.
     *
     * Checks periodically if the overlay is visible to the user.
     * If the overlay is invisible for longer than the threshold,
     * falls back to a notification.
     */
    fun startVisibilityMonitoring() {
        val adapter = OverlayOemAdapter.getInstance(this)
        val checkInterval = adapter.getVisibilityCheckIntervalMs()
        val invisibleThreshold = adapter.getInvisibleThresholdMs()

        visibilityMonitorJob = lifecycleScope.launch {
            var invisibleStartTime: Long? = null
            while (true) {
                delay(checkInterval)

                val isInvisible = adapter.isOverlayInvisible(packageName)
                if (isInvisible) {
                    val currentTime = System.currentTimeMillis()
                    if (invisibleStartTime == null) {
                        invisibleStartTime = currentTime
                        android.util.Log.w(TAG, "Overlay detected as invisible")
                    } else if (currentTime - invisibleStartTime >= invisibleThreshold) {
                        android.util.Log.e(TAG, "Overlay invisible for > ${invisibleThreshold}ms, falling back to notification")
                        viewModel.postFallbackNotification(this@BlockedUrlOverlayActivity)
                        visibilityMonitorJob?.cancel()
                        break
                    }
                } else {
                    invisibleStartTime = null
                }
            }
        }
    }

    /**
     * Stop monitoring the overlay visibility.
     */
    fun stopVisibilityMonitoring() {
        visibilityMonitorJob?.cancel()
        visibilityMonitorJob = null
    }

    override fun onResume() {
        super.onResume()
        // Start visibility monitoring when the overlay becomes visible
        startVisibilityMonitoring()
    }

    override fun onPause() {
        super.onPause()
        // Stop visibility monitoring when the overlay is paused
        stopVisibilityMonitoring()
    }

    override fun onDestroy() {
        super.onDestroy()
        // Ensure visibility monitoring is stopped
        stopVisibilityMonitoring()
    }
}


/**
 * Composable content for the blocked URL overlay.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BlockedUrlOverlayContent(
    viewModel: BlockedUrlOverlayViewModel,
    onGoBack: () -> Unit,
    onViewDetails: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(uiState.actionError) {
        uiState.actionError?.let { error ->
            snackbarHostState.showSnackbar(error)
            viewModel.onDismissActionError()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        "⚠️ Dangerous URL Blocked",
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onGoBack) {
                        Icon(
                            Icons.Default.ArrowBack,
                            contentDescription = "Go back",
                            tint = Color.White
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = when (uiState.riskLevel) {
                        "Critical", "Blocked" -> RiskCritical
                        "High" -> RiskHigh
                        "Medium" -> RiskMedium
                        else -> RiskHigh
                    }
                )
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) }
    ) { paddingValues ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .background(MaterialTheme.colorScheme.background)
                .onKeyEvent { event ->
                    if (event.key == Key.Escape) {
                        onGoBack()
                        true
                    } else {
                        false
                    }
                }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // ── Warning Icon ──────────────────────────────────────────────
                AnimatedVisibility(
                    visible = true,
                    enter = fadeIn() + slideInVertically()
                ) {
                    Icon(
                        imageVector = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> Icons.Default.Dangerous
                            else -> Icons.Default.Warning
                        },
                        contentDescription = "Warning",
                        tint = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> RiskCritical
                            "High" -> RiskHigh
                            "Medium" -> RiskMedium
                            else -> RiskHigh
                        },
                        modifier = Modifier
                            .size(80.dp)
                            .padding(bottom = 8.dp)
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))

                // ── Risk Level Badge ──────────────────────────────────────────
                Card(
                    shape = RoundedCornerShape(8.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> RiskCritical
                            "High" -> RiskHigh
                            "Medium" -> RiskMedium
                            else -> RiskHigh
                        }
                    )
                ) {
                    Text(
                        text = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> "DANGEROUS"
                            "High" -> "HIGH RISK"
                            "Medium" -> "WARNING"
                            else -> "BLOCKED"
                        },
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                        style = MaterialTheme.typography.labelLarge
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                // ── Source Information ────────────────────────────────────────
                if (uiState.senderName.isNotEmpty() && uiState.sourceApp.isNotEmpty()) {
                    Text(
                        text = "A message from ${uiState.senderName} in ${uiState.sourceApp} contains a phishing URL",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
                    )
                } else if (uiState.sourceApp.isNotEmpty()) {
                    Text(
                        text = "A notification from ${uiState.sourceApp} contains a phishing URL",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                // ── Domain Display ───────────────────────────────────────────
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant
                    )
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "Blocked Domain",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = uiState.domain,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = TextAlign.Center
                        )
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                // ── Explanation ───────────────────────────────────────────────
                if (uiState.explanationSummary.isNotEmpty()) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Icon(
                                Icons.Default.Info,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text(
                                text = uiState.explanationSummary,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(24.dp))

                // ── Override Flow ─────────────────────────────────────────────
                if (!uiState.hasContinued) {
                    if (uiState.riskLevel in listOf("Medium", "High", "Critical", "Blocked")) {
                        // Checkbox for high/critical risk
                        if (uiState.riskLevel in listOf("High", "Critical", "Blocked")) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp)
                            ) {
                                Checkbox(
                                    checked = uiState.riskAcknowledged,
                                    onCheckedChange = { viewModel.onRiskAcknowledgedChanged(it) },
                                    modifier = Modifier.testTag("risk_acknowledged_checkbox")
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "I understand the risks",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }

                            Spacer(modifier = Modifier.height(8.dp))

                            // Cooldown countdown
                            if (uiState.cooldownRemaining > 0) {
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(8.dp),
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.surfaceVariant
                                    )
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        horizontalArrangement = Arrangement.Center,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(20.dp),
                                            strokeWidth = 2.dp
                                        )
                                        Spacer(modifier = Modifier.width(12.dp))
                                        Text(
                                            text = "Please wait ${uiState.cooldownRemaining} seconds before continuing",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }

                            // Token expired warning
                            if (uiState.tokenExpired) {
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(8.dp),
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.errorContainer
                                    )
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            Icons.Default.Info,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.error,
                                            modifier = Modifier.size(20.dp)
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = "Override token expired. Please re-confirm.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.error
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(16.dp))

                        // Continue Anyway button
                        Button(
                            onClick = { viewModel.onContinueAnyway() },
                            enabled = when (uiState.riskLevel) {
                                "Medium" -> true
                                "High", "Critical", "Blocked" ->
                                    uiState.riskAcknowledged && uiState.overrideAvailable && !uiState.tokenExpired
                                else -> false
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("continue_anyway_button"),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = when (uiState.riskLevel) {
                                    "Critical", "Blocked" -> RiskCritical
                                    "High" -> RiskHigh
                                    "Medium" -> RiskMedium
                                    else -> RiskHigh
                                }
                            )
                        ) {
                            Text(
                                text = "Continue Anyway",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }

                // ── Post-Override State ───────────────────────────────────────
                if (uiState.hasContinued) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.tertiaryContainer
                        )
                    ) {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.tertiary,
                                modifier = Modifier.size(48.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "You have chosen to continue",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onTertiaryContainer
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "The URL will open. Be cautious and do not enter any personal information.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onTertiaryContainer,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(24.dp))

                // ── Action Buttons ────────────────────────────────────────────
                if (!uiState.allowActionDone) {
                    OutlinedButton(
                        onClick = { viewModel.onAllowDomain() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("allow_domain_button")
                    ) {
                        Icon(
                            Icons.Default.Shield,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Allow This Domain")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                } else {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(8.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Domain added to allowlist",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                }

                if (!uiState.blockActionDone) {
                    OutlinedButton(
                        onClick = { viewModel.onBlockDomain() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("block_domain_button"),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = RiskCritical
                        )
                    ) {
                        Icon(
                            Icons.Default.Dangerous,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Block This Domain")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                } else {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(8.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = RiskCritical.copy(alpha = 0.1f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = RiskCritical,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Domain added to blocklist",
                                style = MaterialTheme.typography.bodyMedium,
                                color = RiskCritical
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                }

                // Go Back button
                OutlinedButton(
                    onClick = onGoBack,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .testTag("go_back_button")
                ) {
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Go Back")
                }
            }
        }
    }
}
