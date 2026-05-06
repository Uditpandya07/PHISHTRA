/**
 * VPN conflict resolution screen for PhishGuard.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T6)
 *
 * Shows when a VPN conflict is detected and provides resolution options.
 */
package com.phishguard.ui.vpn

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.phishguard.vpn.VpnConflictResult
import com.phishguard.vpn.VpnConflictType

/**
 * VPN conflict resolution screen.
 *
 * Shows the conflict details and provides resolution options.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VpnConflictResolutionScreen(
    conflictResult: VpnConflictResult,
    onReplaceVpn: () -> Unit,
    onKeepExisting: () -> Unit,
    onBack: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("VPN Conflict Detected") },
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

            // Warning icon
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = "Warning",
                modifier = Modifier.size(80.dp),
                tint = MaterialTheme.colorScheme.error
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Title
            Text(
                text = getConflictTitle(conflictResult.conflictType),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(16.dp))

            // Description
            Text(
                text = conflictResult.description,
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(32.dp))

            // Resolution options based on conflict type
            when (conflictResult.conflictType) {
                VpnConflictType.ANOTHER_VPN_ACTIVE -> {
                    AnotherVpnActiveOptions(
                        onReplaceVpn = onReplaceVpn,
                        onKeepExisting = onKeepExisting
                    )
                }
                VpnConflictType.ALWAYS_ON_VPN -> {
                    AlwaysOnVpnOptions(onBack = onBack)
                }
                VpnConflictType.CORPORATE_VPN_INSTALLED -> {
                    CorporateVpnOptions(
                        packageName = conflictResult.conflictingPackage ?: "Unknown",
                        onKeepExisting = onKeepExisting
                    )
                }
                VpnConflictType.PERMISSION_REVOKED -> {
                    PermissionRevokedOptions(onReplaceVpn = onReplaceVpn)
                }
                VpnConflictType.NO_CONFLICT -> {
                    Text(
                        text = "No conflicts detected. You can enable the VPN.",
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            }
        }
    }
}

@Composable
private fun AnotherVpnActiveOptions(
    onReplaceVpn: () -> Unit,
    onKeepExisting: () -> Unit
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "Only one VPN can be active at a time. Choose an option:",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(16.dp))

        Button(
            onClick = onReplaceVpn,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp)
        ) {
            Text("Replace Existing VPN", fontWeight = FontWeight.Bold)
        }

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedButton(
            onClick = onKeepExisting,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            Text("Keep Existing VPN")
        }
    }
}

@Composable
private fun AlwaysOnVpnOptions(onBack: () -> Unit) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "To use PhishGuard VPN, please disable always-on VPN in your system Settings:",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(12.dp))

        Text(
            text = "1. Open Settings\n" +
                    "2. Go to Network & Internet > VPN\n" +
                    "3. Disable Always-on VPN\n" +
                    "4. Return to PhishGuard and try again",
            style = MaterialTheme.typography.bodyMedium
        )

        Spacer(modifier = Modifier.height(16.dp))

        OutlinedButton(
            onClick = onBack,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            Text("Go Back")
        }
    }
}

@Composable
private fun CorporateVpnOptions(
    packageName: String,
    onKeepExisting: () -> Unit
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "A corporate VPN ($packageName) is installed on your device. " +
                    "PhishGuard VPN may not work with your organization's VPN.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(16.dp))

        OutlinedButton(
            onClick = onKeepExisting,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            Text("Keep Corporate VPN Active")
        }
    }
}

@Composable
private fun PermissionRevokedOptions(onReplaceVpn: () -> Unit) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "VPN permission has been revoked. Please re-enable it to use URL blocking.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(16.dp))

        Button(
            onClick = onReplaceVpn,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp)
        ) {
            Text("Re-enable VPN Permission", fontWeight = FontWeight.Bold)
        }
    }
}

private fun getConflictTitle(conflictType: VpnConflictType): String {
    return when (conflictType) {
        VpnConflictType.ANOTHER_VPN_ACTIVE -> "Another VPN is Active"
        VpnConflictType.ALWAYS_ON_VPN -> "Always-on VPN Detected"
        VpnConflictType.CORPORATE_VPN_INSTALLED -> "Corporate VPN Detected"
        VpnConflictType.PERMISSION_REVOKED -> "VPN Permission Revoked"
        VpnConflictType.NO_CONFLICT -> "No Conflicts"
    }
}
