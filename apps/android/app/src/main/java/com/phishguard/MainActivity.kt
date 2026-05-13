/**
 * PhishGuard Android Main Activity.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1)
 *
 * Entry point for the PhishGuard Android app. Sets up Compose navigation
 * and the main scanner screen.
 */
package com.phishguard

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.navigation.compose.rememberNavController
import com.phishguard.scanner.ScanContext
import androidx.compose.runtime.collectAsState
import com.phishguard.ui.theme.PhishGuardTheme

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

class MainActivity : ComponentActivity() {
    private val _route = MutableStateFlow<String?>(null)
    
    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val route = intent.getStringExtra("route")
        if (route != null) {
            _route.value = route
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Handle notification click intent — navigate to result screen
        val navigateToResult = intent?.getBooleanExtra("navigate_to_result", false) ?: false
        val scanResultJson = intent?.getStringExtra("scan_result_json")
        val domain = intent?.getStringExtra("domain")
        
        val initialRoute = intent?.getStringExtra("route")
        if (initialRoute != null) {
            _route.value = initialRoute
        }

        enableEdgeToEdge()
        setContent {
            val navController = rememberNavController()

            // If launched from notification, navigate to result screen
            if (navigateToResult && scanResultJson != null && domain != null) {
                // Parse the scan result and store it temporarily
                val app = PhishGuardApp.instance
                val scannerService = app.scannerService
                val result = scannerService.parseResultFromJson(
                    json = scanResultJson,
                    url = domain,
                    domain = domain,
                    durationMs = 0
                )

                LaunchedEffect(scanResultJson) {
                    if (result != null) {
                        // Store the scan result in history and navigate to it
                        val historyId = app.database.scanHistoryDao().insert(
                            com.phishguard.data.entity.ScanHistoryEntity(
                                url = result.normalizedUrl,
                                domain = result.domain,
                                riskLevel = result.riskLevel,
                                riskScore = result.riskScore,
                                action = result.action,
                                resultJson = result.rawJson,
                                ruleMatchCount = result.ruleMatchCount,
                                scanDurationMs = result.scanDurationMs,
                                scanContext = ScanContext.NOTIFICATION,
                                scanContextLabel = "Notification"
                            )
                        )
                        navController.navigate(Routes.resultRoute(historyId))
                    }
                }
            }

            val deepLinkRoute = _route.asStateFlow().collectAsState().value
            
            android.util.Log.d("PhishGuardMainActivity", "Compose: deepLinkRoute=$deepLinkRoute")

            PhishGuardTheme {
                android.util.Log.d("PhishGuardMainActivity", "Inside PhishGuardTheme")
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    android.util.Log.d("PhishGuardMainActivity", "Rendering PhishGuardNavHost")
                    PhishGuardNavHost(navController = navController)
                    
                    // Handle deep link route if provided
                    LaunchedEffect(deepLinkRoute) {
                        android.util.Log.d("PhishGuardMainActivity", "LaunchedEffect: navigating to $deepLinkRoute")
                        if (deepLinkRoute != null) {
                            navController.navigate(deepLinkRoute)
                            _route.value = null // Clear after navigation
                        }
                    }
                }
            }
        }
    }
}
