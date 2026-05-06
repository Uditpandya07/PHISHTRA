/**
 * Overlay (SYSTEM_ALERT_WINDOW) permission onboarding screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service permission onboarding (S15-T5)
 *
 * Second screen in the accessibility onboarding flow explaining the
 * SYSTEM_ALERT_WINDOW permission for threat badge overlays.
 *
 * S15-T5 Subtasks:
 * - Illustration showing badge overlay concept
 * - "We show small shield icons next to unsafe URLs — they never block your taps"
 * - "Enable Overlay" button (opens system permission settings)
 * - Handle overlay permission denial gracefully: badges disabled, but notification warnings still work
 */
package com.phishguard.ui.onboarding

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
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
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.Warning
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
 * Overlay (SYSTEM_ALERT_WINDOW) permission onboarding screen.
 *
 * This is the second screen shown after the user grants Accessibility Service
 * permission. It explains the SYSTEM_ALERT_WINDOW permission needed for
 * displaying threat badge overlays on screen.
 *
 * @param onNavigateBack Callback to navigate back.
 * @param onSkip Callback when user chooses to skip overlay permission.
 * @param onFinish Callback when onboarding is complete (permission granted or skipped).
 * @param isPermissionGranted Whether SYSTEM_ALERT_WINDOW permission is already granted.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OverlayPermissionScreen(
    onNavigateBack: () -> Unit = {},
    onSkip: () -> Unit = {},
    onFinish: () -> Unit = {},
    isPermissionGranted: Boolean = false
) {
    val context = LocalContext.current

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Threat Badge Overlay") },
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
                Icons.Default.Shield,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(80.dp)
            )

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = "Visual Threat Badges",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "PhishGuard can show small shield icons next to " +
                        "unsafe URLs on your screen, so you can see " +
                        "threats at a glance.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── How Badges Work ───────────────────────────────────────────────
            Text(
                text = "How Badges Work",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )

            Spacer(modifier = Modifier.height(12.dp))

            BadgeFeatureCard(
                icon = Icons.Default.Shield,
                title = "Color-Coded Shields",
                description = "Green for safe, yellow for suspicious, " +
                        "red for dangerous URLs."
            )

            Spacer(modifier = Modifier.height(8.dp))

            BadgeFeatureCard(
                icon = Icons.Default.Visibility,
                title = "Tap for Details",
                description = "Tap a badge to see a summary of the " +
                        "threat and take action."
            )

            Spacer(modifier = Modifier.height(8.dp))

            BadgeFeatureCard(
                icon = Icons.Default.Warning,
                title = "Non-Intrusive",
                description = "Badges never block your taps — they " +
                        "appear next to URLs without interfering."
            )

            Spacer(modifier = Modifier.height(32.dp))

            // ── Privacy Note ──────────────────────────────────────────────────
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
                        Icons.Default.Shield,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Badges only display risk level and domain. " +
                                "No screen content is stored or sent anywhere.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // ── Permission Status ─────────────────────────────────────────────
            if (isPermissionGranted) {
                // Overlay permission already granted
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
                    onClick = onFinish,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Complete Setup")
                }
            } else {
                // ── Permission not granted — show enable button ────────────────
                Button(
                    onClick = {
                        openOverlaySettings(context)
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        Icons.Default.Shield,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Enable Threat Badges")
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedButton(
                    onClick = onSkip,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Skip — I'll use notifications only")
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Graceful Degradation Note ─────────────────────────────────────
            if (!isPermissionGranted) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                    )
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = "Without overlay permission:",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "• Threat badges will not appear on screen\n" +
                                    "• Notification warnings will still work\n" +
                                    "• You can enable badges later in Settings",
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
 * A card explaining a badge feature.
 */
@Composable
private fun BadgeFeatureCard(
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
 * Open the system settings page for overlay (SYSTEM_ALERT_WINDOW) permission.
 *
 * On Android 8.0+ (API 26+), this opens the "Display over other apps" settings
 * page for the PhishGuard app.
 */
private fun openOverlaySettings(context: Context) {
    val intent = if (true) {
        Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}")
        )
    } else {
        // Fallback for older devices — open app info settings
        Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${context.packageName}")
        )
    }
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
}
