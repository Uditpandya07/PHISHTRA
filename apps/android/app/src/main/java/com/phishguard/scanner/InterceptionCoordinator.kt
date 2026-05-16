package com.phishguard.scanner

import android.content.Context
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import com.phishguard.scanner.StreamingUrlParser
import com.phishguard.scanner.ScannerService
import java.util.concurrent.ConcurrentHashMap

/**
 * Isolated coordinator for URL click interception logic.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Decoupling (Issue 5)
 */
class InterceptionCoordinator(
    private val context: Context,
    private val scanResultCache: ConcurrentHashMap<String, ScannerService.ScanResult>,
    private val onScanAsync: (String, String) -> Unit
) {
    private val TAG = "InterceptionCoord"

    fun handleInterception(event: AccessibilityEvent, packageName: String) {
        try {
            val source = event.source ?: return
            val nodeText = source.text?.toString()
            val contentDesc = source.contentDescription?.toString()
            source.recycle()

            val textToCheck = buildString {
                if (!nodeText.isNullOrBlank()) append(nodeText).append(' ')
                if (!contentDesc.isNullOrBlank()) append(contentDesc)
            }.trim()

            if (textToCheck.isBlank()) return

            var clickedUrls = StreamingUrlParser.extractUrls(textToCheck).map { it.materialize(textToCheck).toString() }
            if (clickedUrls.isEmpty()) {
                val candidate = textToCheck.trim().trimEnd('.', ',', '!', '?', ')')
                if (candidate.contains('.') && !candidate.contains(' ') && candidate.length < 253) {
                    clickedUrls = listOf(candidate)
                }
            }

            for (rawUrl in clickedUrls) {
                val normalizedUrl = normalize(rawUrl)
                val cached = scanResultCache[normalizedUrl.lowercase()]

                if (cached == null || cached.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                    onScanAsync(normalizedUrl, packageName)
                    return
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Interception error: ${e.message}")
        }
    }

    private fun normalize(url: String): String {
        return when {
            url.lowercase().startsWith("http://") || url.lowercase().startsWith("https://") -> url
            url.lowercase().startsWith("www.") -> "https://$url"
            else -> "https://$url"
        }
    }
}
