/**
 * Notification listener permission rationale dialog.
 *
 * AGENT_ANDROID — Sprint 12: Permission education flow (S12-T6)
 *
 * Shows an educational dialog explaining why notification access is needed,
 * how data is used, and privacy guarantees before requesting the
 * BIND_NOTIFICATION_LISTENER_SERVICE permission.
 *
 * # Privacy
 *
 * - The dialog clearly states that no notification content is stored or sent.
 * - Only URLs are scanned — messages are never read.
 * - The permission is only requested after the user understands the scope.
 */
package com.phishguard.ui.permissions

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/**
 * Notification listener permission rationale dialog.
 *
 * Shows an educational dialog with:
 * - Illustration explaining notification scanning
 * - Bullet points about privacy: no content stored, no network sent, only URLs scanned
 * - "Enable" button that opens system Settings for notification access
 * - "Maybe Later" button to dismiss
 *
 * @param onDismiss Called when the user dismisses the dialog.
 * @param onEnable Called when the user wants to enable notification access.
 */
@Composable
fun NotificationPermissionDialog(
    onDismiss: () -> Unit,
    onEnable: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(16.dp),
        title = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    Icons.Default.Notifications,
                    contentDescription = null,
                    modifier = Modifier.size(48.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Enable Notification Protection",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center
                )
            }
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "PhishGuard can proactively scan URLs in your notifications to protect you from phishing attacks before you open them.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(4.dp))

                // Privacy bullet points
                PrivacyBulletPoint(
                    icon = Icons.Default.Security,
                    text = "We only scan URLs — we never read your messages"
                )
                PrivacyBulletPoint(
                    icon = Icons.Default.PrivacyTip,
                    text = "No notification content is stored or sent to any server"
                )
                PrivacyBulletPoint(
                    icon = Icons.Default.Notifications,
                    text = "Only the risk decision is saved locally on your device"
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    text = "You can disable this at any time from Settings.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = onEnable,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Enable Protection")
            }
        },
        dismissButton = {
            OutlinedButton(
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Maybe Later")
            }
        }
    )
}

/**
 * A bullet point with an icon and text for the privacy explanation.
 */
@Composable
private fun PrivacyBulletPoint(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth()
    ) {
        Icon(
            icon,
            contentDescription = null,
            modifier = Modifier.size(20.dp),
            tint = MaterialTheme.colorScheme.primary
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}
