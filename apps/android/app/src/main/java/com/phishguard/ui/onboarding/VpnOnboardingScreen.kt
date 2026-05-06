/**
 * VPN permission onboarding screen for PhishGuard.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T3)
 *
 * Educates the user about VPN-based URL blocking before requesting
 * the VPN permission. Explains privacy guarantees and VPN impact.
 */
package com.phishguard.ui.onboarding

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * VPN permission onboarding screen.
 *
 * Shows privacy education and requests VPN permission when user taps
 * "Enable URL Blocker".
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VpnOnboardingScreen(
    onEnableVpn: () -> Unit,
    onMaybeLater: () -> Unit,
    onBack: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("URL Blocker") },
                navigationIcon = {
                    TextButton(onClick = onBack) {
                        Text("Back")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(24.dp)
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Spacer(modifier = Modifier.height(32.dp))

            // Shield icon
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = "URL Blocker Shield",
                modifier = Modifier.size(96.dp),
                tint = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Title
            Text(
                text = "Block Unsafe URLs Before They Load",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(16.dp))

            // Description
            Text(
                text = "PhishGuard can block phishing URLs before they load in your browser. " +
                        "This uses a local VPN that only checks domain names against our blocklist.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(32.dp))

            // Privacy bullet points
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "Privacy & Security",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    PrivacyBulletPoint(
                        text = "We only check domain names against our blocklist — we never see your passwords, messages, or personal data"
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyBulletPoint(
                        text = "No browsing data is sent to any server — all blocking decisions are made locally on your device"
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyBulletPoint(
                        text = "You can pause the VPN at any time from the notification shade"
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyBulletPoint(
                        text = "The VPN only blocks unsafe URLs — all other traffic passes through normally"
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // VPN impact card
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.tertiaryContainer
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "What to Expect",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    Text(
                        text = "• When active, this may slightly increase battery usage\n" +
                                "• You can pause it anytime from the notification shade\n" +
                                "• If you use a corporate VPN, this feature may not work\n" +
                                "• You can disable it in Settings at any time",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // Enable button
            Button(
                onClick = onEnableVpn,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary
                )
            ) {
                Icon(
                    imageVector = Icons.Default.Security,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Enable URL Blocker",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            // Maybe Later button
            OutlinedButton(
                onClick = onMaybeLater,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("Maybe Later")
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

@Composable
private fun PrivacyBulletPoint(text: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top
    ) {
        Text(
            text = "• ",
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
