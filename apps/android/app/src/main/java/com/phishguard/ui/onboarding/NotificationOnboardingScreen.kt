/**
 * Notification permission onboarding screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: Notification permission onboarding (S13-T5)
 *
 * Dedicated onboarding screen for notification listener permission with
 * privacy education. Explains what notification scanning does, how data
 * is handled, and privacy guarantees.
 *
 * S13-T5 Subtasks:
 * - Illustration explaining notification scanning concept
 * - Bullet points about privacy:
 *   - "We only scan URLs — we never read your messages"
 *   - "No notification content is stored or sent to any server"
 *   - "Only the risk decision is saved locally"
 * - "Enable Protection" button (opens system Settings for notification access)
 * - "Maybe Later" button
 * - Show screen only on first activation of notification scanner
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
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.phishguard.ui.theme.RiskSafe

/**
 * Notification permission onboarding screen.
 *
 * @param onNavigateBack Callback to navigate back.
 * @param onMaybeLater Callback when user chooses "Maybe Later".
 * @param isPermissionGranted Whether notification access is already granted.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationOnboardingScreen(
    onNavigateBack: () -> Unit = {},
    onMaybeLater: () -> Unit = {},
    isPermissionGranted: Boolean = false
) {
    val context = LocalContext.current

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Notification Protection") },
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
                Icons.Default.Notifications,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(80.dp)
            )

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = "Proactive Notification Protection",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "PhishGuard can automatically scan URLs from " +
                        "incoming notifications and warn you about " +
                        "phishing links before you open them.",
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
                title = "URL Detection",
                description = "When a notification arrives, PhishGuard " +
                        "checks if it contains any URLs."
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
                icon = Icons.Default.Notifications,
                title = "Warning Alerts",
                description = "If a dangerous URL is detected, you'll " +
                        "receive a warning notification immediately."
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
                text = "We only scan URLs — we never read your messages"
            )
            PrivacyBullet(
                text = "No notification content is stored or sent to any server"
            )
            PrivacyBullet(
                text = "Only the risk decision is saved locally"
            )
            PrivacyBullet(
                text = "You can disable notification scanning at any time"
            )
            PrivacyBullet(
                text = "If a chat app hides message previews, Android may not expose the URL to PhishGuard"
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── Action Buttons ────────────────────────────────────────────────
            if (isPermissionGranted) {
                // Permission already granted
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
                            text = "Notification access is enabled",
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
                // Permission not granted — show enable button
                Button(
                    onClick = {
                        // Open system notification access settings
                        val intent = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                        } else {
                            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                        }
                        context.startActivity(intent)
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        Icons.Default.Notifications,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Enable Protection")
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
            if (!isPermissionGranted) {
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
                            text = "Notification scanning is disabled until you grant access.",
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
