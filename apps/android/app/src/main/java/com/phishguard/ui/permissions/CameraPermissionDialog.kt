/**
 * Camera permission rationale dialog.
 *
 * AGENT_ANDROID — Sprint 12: Permission education flow (S12-T6)
 *
 * Shows an educational dialog explaining why camera permission is needed
 * for QR scanning, how data is used, and privacy guarantees before
 * requesting the CAMERA permission.
 *
 * # Privacy
 *
 * - The dialog clearly states that QR content is scanned locally.
 * - No images or URLs are uploaded for cloud decoding.
 * - Gallery images are processed in-memory and discarded after scan.
 */
package com.phishguard.ui.permissions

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
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/**
 * Camera permission rationale dialog.
 *
 * Shows an educational dialog with:
 * - Illustration showing QR scanning use case
 * - Explanation that QR content is scanned locally, never uploaded
 * - "Enable" button that triggers system camera permission prompt
 * - "Maybe Later" button to dismiss
 *
 * @param onDismiss Called when the user dismisses the dialog.
 * @param onEnable Called when the user wants to grant camera permission.
 */
@Composable
fun CameraPermissionDialog(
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
                    Icons.Default.QrCodeScanner,
                    contentDescription = null,
                    modifier = Modifier.size(48.dp),
                    tint = MaterialTheme.colorScheme.primary
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Camera Access for QR Scanning",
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
                    text = "PhishGuard uses your camera to scan QR codes that may contain phishing URLs. All scanning is done entirely on your device.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(4.dp))

                // Privacy bullet points
                PrivacyBulletPoint(
                    icon = Icons.Default.QrCodeScanner,
                    text = "QR code content is scanned locally on your device"
                )
                PrivacyBulletPoint(
                    icon = Icons.Default.PrivacyTip,
                    text = "No images or URLs are uploaded for cloud decoding"
                )
                PrivacyBulletPoint(
                    icon = Icons.Default.CameraAlt,
                    text = "Gallery images are processed in-memory and discarded"
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    text = "You can revoke this permission at any time from Settings.",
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
                Text("Enable Camera Access")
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
