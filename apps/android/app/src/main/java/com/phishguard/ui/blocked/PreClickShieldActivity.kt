package com.phishguard.ui.blocked

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * An immediate, transparent full-screen shield that intercepts taps on URLs.
 * It prevents the browser from loading the URL while a local synchronous cache
 * lookup (or fast async lookup) is performed.
 */
class PreClickShieldActivity : ComponentActivity() {

    companion object {
        private const val TAG = "PreClickShieldActivity"
        const val EXTRA_URL = "extra_url"
        const val EXTRA_PACKAGE = "extra_package"

        fun createIntent(context: Context, url: String, packageName: String): Intent {
            return Intent(context, PreClickShieldActivity::class.java).apply {
                putExtra(EXTRA_URL, url)
                putExtra(EXTRA_PACKAGE, packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        window?.let { win ->
            win.setFlags(
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
            )
            win.attributes = win.attributes.apply {
                dimAmount = 0.2f
            }
        }

        setContent {
            PreClickShieldContent()
        }

        val url = intent.getStringExtra(EXTRA_URL) ?: return finish()
        val packageName = intent.getStringExtra(EXTRA_PACKAGE) ?: ""

        val app = application as PhishGuardApp
        
        lifecycleScope.launch(Dispatchers.IO) {
            val normalizedUrl = url.lowercase().trim()
            val domain = try { Uri.parse(url).host?.lowercase() ?: "" } catch (e: Exception) { "" }
            
            // Poll for up to 2.5 seconds (synchronize with VPN connection gate)
            var cached = app.sharedScanResultCache.get(normalizedUrl) ?: app.sharedScanResultCache.getByDomain(domain)
            val startTime = System.currentTimeMillis()
            
            // Trigger background scan if not already in progress
            if (cached == null && domain.isNotEmpty()) {
                app.urlBlockingEngine.triggerBackgroundScan(domain)
            }
            
            while (cached == null && System.currentTimeMillis() - startTime < 2500) {
                kotlinx.coroutines.delay(100)
                cached = app.sharedScanResultCache.get(normalizedUrl) ?: app.sharedScanResultCache.getByDomain(domain)
            }
            
            withContext(Dispatchers.Main) {
                if (cached != null && cached.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                    val blockIntent = BlockedUrlOverlayActivity.createIntent(
                        context = this@PreClickShieldActivity,
                        detectedUrl = url,
                        domain = cached.domain,
                        riskLevel = cached.riskLevel,
                        explanationSummary = cached.explanationSummary,
                        sourcePackage = packageName,
                        sourceApp = packageName,
                        scanResultJson = cached.rawJson
                    )
                    // Use FLAG_ACTIVITY_CLEAR_TASK to ensure we replace the browser
                    blockIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    startActivity(blockIntent)
                } else {
                    // ── FIX: Re-launch the original browser intent for safe/unknown URLs ──
                    try {
                        val browserIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(browserIntent)
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to open safe URL: ${e.message}")
                    }
                }
                finish()
            }
        }
    }
}

@Composable
fun PreClickShieldContent() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.4f))
            .clickable(enabled = true) { /* consume all taps */ },
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = Color.White)
            Spacer(modifier = Modifier.height(20.dp))
            Text(
                text = "Checking this link before it opens",
                color = Color.White,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "PhishGuard is verifying the destination locally.",
                color = Color.White.copy(alpha = 0.82f),
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center
            )
        }
    }
}
