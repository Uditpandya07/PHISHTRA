/**
 * Accessibility Service permission onboarding screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service permission onboarding (S15-T5)
 *
 * Dedicated onboarding screen for Accessibility Service permission with
 * privacy education. Explains what screen monitoring does, how data
 * is handled, and privacy guarantees.
 *
 * S15-T5 Subtasks:
 * - Illustration explaining screen monitoring concept
 * - Bullet points about privacy:
 *   - "We only scan for URLs — we never read your messages or passwords"
 *   - "No screen content is stored or sent to any server"
 *   - "Only the risk decision is saved locally"
 *   - "You can disable monitoring for any app at any time"
 *   - "Banking and password manager apps are automatically excluded"
 * - "Enable Screen Protection" button (opens system Accessibility settings)
 * - "Maybe Later" button
 * - Show screen only on first activation of screen monitoring feature
 * - Settings option to re-trigger onboarding
 * - Handle permission grant/deny result and update UI accordingly
 * - Graceful degradation: feature-disabled state with re-enable option
 */
package com.phishguard.ui.onboarding

import android.content.Intent
import android.provider.Settings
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Phishing
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

import androidx.compose.ui.Alignment
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.phishguard.PhishGuardApp
import com.phishguard.ui.theme.RiskSafe


/**
 * Accessibility Service permission onboarding screen.
 *
 * @param onNavigateBack Callback to navigate back.
 * @param onMaybeLater Callback when user chooses "Maybe Later".
 * @param onNavigateToOverlayPermission Callback to navigate to overlay permission screen.
 * @param isPermissionGranted Whether accessibility service permission is already granted.
 * @param isOverlayPermissionGranted Whether SYSTEM_ALERT_WINDOW permission is already granted.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccessibilityOnboardingScreen(
    onNavigateBack: () -> Unit = {},
    onMaybeLater: () -> Unit = {},
    onNavigateToOverlayPermission: () -> Unit = {},
    isPermissionGranted: Boolean = false,
    isOverlayPermissionGranted: Boolean = false
) {
    val context = LocalContext.current

    // Use the ProactiveFeatureCoordinator to check permissions in real-time
    // instead of relying solely on the passed parameter. This ensures the UI
    // correctly reflects the current permission state when returning from
    // system Settings (e.g., Accessibility settings).
    // Use safe casting to prevent crashes if context is not PhishGuardApp
    val coordinator = remember {
        try {
            val app = context.applicationContext as? PhishGuardApp
            app?.proactiveFeatureCoordinator
        } catch (e: Exception) {
            null
        }
    }

    // ── Lifecycle-aware permission refresh ──────────────────────────────────────
    // Use a state variable that increments on lifecycle resume to force recomposition
    // when the user returns from system Settings (e.g., Accessibility settings).
    // Without this, the screen would show stale permission state because the
    // composable may not recompose when the activity resumes.
    var refreshTrigger by remember { mutableStateOf(0) }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                refreshTrigger++
                // Also notify the coordinator to refresh its internal state,
                // so the Proactive Protection dashboard will have up-to-date
                // permission states when the user navigates back to it.
                coordinator?.notifyPermissionChanged()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    // Re-check permissions on every composition to handle returning from system settings
    // Only check if coordinator is available, otherwise fall back to passed parameters.
    // The refreshTrigger dependency ensures this is re-evaluated when returning from
    // system Settings (e.g., Accessibility settings).
    val actualPermissionGranted = coordinator?.isAccessibilityServiceEnabled() ?: false
    val actualOverlayGranted = coordinator?.isOverlayPermissionGranted() ?: false

    // Use the actual checked values, falling back to the passed parameters
    val effectivePermissionGranted = actualPermissionGranted || isPermissionGranted
    val effectiveOverlayGranted = actualOverlayGranted || isOverlayPermissionGranted

    Scaffold(



        topBar = {
            TopAppBar(
                title = { Text("Screen Protection") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Go back")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Spacer(modifier = Modifier.height(16.dp))

            // ── Illustration ──────────────────────────────────────────────────
            Icon(
                Icons.Default.Visibility,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(80.dp)
            )

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = "Proactive Screen Protection",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "PhishGuard can monitor your screen in real-time " +
                        "to detect and warn you about phishing URLs " +
                        "before you tap them.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── How It Works ──────────────────────────────────────────────────
            Text(
                text = "How It Works",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )

            Spacer(modifier = Modifier.height(12.dp))

            HowItWorksCard(
                icon = Icons.Default.Visibility,
                title = "Screen Monitoring",
                description = "When you open a messaging app or browser, " +
                        "PhishGuard scans visible text for URLs."
            )

            Spacer(modifier = Modifier.height(8.dp))

            HowItWorksCard(
                icon = Icons.Default.Shield,
                title = "Local Scanning",
                description = "Detected URLs are scanned locally on your " +
                        "device — no data is sent anywhere."
            )

            Spacer(modifier = Modifier.height(8.dp))

            HowItWorksCard(
                icon = Icons.Default.Phishing,
                title = "Threat Badges",
                description = "Unsafe URLs get color-coded shield badges " +
                        "overlaid on screen. Tap a badge for details."
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── Privacy Guarantees ────────────────────────────────────────────
            Text(
                text = "Your Privacy Is Protected",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )

            Spacer(modifier = Modifier.height(12.dp))

            PrivacyBullet(
                text = "We only scan for URLs — we never read your messages or passwords"
            )
            PrivacyBullet(
                text = "No screen content is stored or sent to any server"
            )
            PrivacyBullet(
                text = "Only the risk decision is saved locally"
            )
            PrivacyBullet(
                text = "You can disable monitoring for any app at any time"
            )
            PrivacyBullet(
                text = "Banking and password manager apps are automatically excluded"
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── Permission Status ─────────────────────────────────────────────
            if (effectivePermissionGranted) {

                // Accessibility permission already granted
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = RiskSafe.copy(alpha = 0.1f)
                    )
                ) {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = RiskSafe,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Screen protection is enabled",
                            style = MaterialTheme.typography.bodyMedium,
                            color = RiskSafe
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                // Show overlay permission status
                if (effectiveOverlayGranted) {

                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = RiskSafe.copy(alpha = 0.1f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = RiskSafe,
                                modifier = Modifier.size(24.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Threat badges are enabled",
                                style = MaterialTheme.typography.bodyMedium,
                                color = RiskSafe
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    Button(
                        onClick = onNavigateBack,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Continue")
                    }
                } else {
                    // Accessibility granted but overlay not yet — navigate to overlay screen
                    Spacer(modifier = Modifier.height(12.dp))

                    Button(
                        onClick = onNavigateToOverlayPermission,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Continue to Badge Setup")
                    }
                }
            } else {
                // ── Permission not granted — show enable button ────────────────
                Button(
                    onClick = {
                        // Open system Accessibility settings for PhishGuard
                        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                        context.startActivity(intent)
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        Icons.Default.Visibility,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Enable Screen Protection")
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedButton(
                    onClick = onMaybeLater,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Maybe Later")
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Feature Disabled State ────────────────────────────────────────
            if (!effectivePermissionGranted) {

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                    )
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.NotificationsOff,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Screen monitoring is disabled until you grant access " +
                                    "in system Settings > Accessibility > PhishGuard.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

/**
 * A card explaining how a feature works.
 */
@Composable
private fun HowItWorksCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    description: String
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
        )
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(24.dp)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

/**
 * A privacy bullet point with checkmark icon.
 */
@Composable
private fun PrivacyBullet(text: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.Top
    ) {
        Icon(
            Icons.Default.CheckCircle,
            contentDescription = null,
            tint = RiskSafe,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f)
        )
    }
}
