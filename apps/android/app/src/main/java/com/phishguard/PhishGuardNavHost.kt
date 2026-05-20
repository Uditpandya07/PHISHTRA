/**
 * PhishGuard Android Navigation Host.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1), Result/warning screen (S13-T2),
 *                            Share result screen (S13-T3), QR scan result flow (S13-T4),
 *                            Notification permission onboarding (S13-T5),
 *                            Settings and history screens (S13-T6),
 *                            Allowlist/blocklist UI (S13-T7)
 *
 * Defines the Compose navigation graph for the app.
 */
package com.phishguard

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.phishguard.ui.allowblock.AllowBlockListScreen
import com.phishguard.ui.history.HistoryScreen
import com.phishguard.ui.monitoring.AppMonitoringScreen
import com.phishguard.ui.notification.NotificationAppConfigScreen
import com.phishguard.ui.onboarding.AccessibilityOnboardingScreen
import com.phishguard.ui.onboarding.NotificationOnboardingScreen
import com.phishguard.ui.onboarding.OverlayPermissionScreen
import com.phishguard.ui.onboarding.VpnOnboardingScreen
import com.phishguard.ui.privacy.PrivacyDashboardScreen
import com.phishguard.ui.proactive.ProactiveStatusDashboard
import com.phishguard.ui.result.ResultScreen
import com.phishguard.ui.scanner.ScannerScreen
import com.phishguard.ui.settings.SettingsScreen
import com.phishguard.ui.settings.OpenSourceLicensesScreen
import com.phishguard.ui.threat.ThreatDashboardScreen
import com.phishguard.ui.vpn.VpnAppSelectionScreen
import com.phishguard.ui.vpn.VpnConflictResolutionScreen
import com.phishguard.ui.vpn.VpnStatsScreen
import com.phishguard.vpn.BlockingEngineStats
import com.phishguard.vpn.PhishGuardVpnService
import com.phishguard.vpn.UnknownDomainPolicy
import com.phishguard.vpn.VpnConflictResult
import com.phishguard.vpn.VpnConflictType

/**
 * Navigation route constants.
 */
object Routes {
    const val SCANNER = "scanner"
    const val RESULT = "result/{scanId}"
    const val SETTINGS = "settings"
    const val HISTORY = "history"
    const val ALLOW_BLOCK_LIST = "allow_block_list"
    const val APP_MONITORING = "app_monitoring"
    const val LICENSE = "license"
    const val NOTIFICATION_ONBOARDING = "notification_onboarding"
    const val ACCESSIBILITY_ONBOARDING = "accessibility_onboarding"
    const val OVERLAY_PERMISSION = "overlay_permission"
    const val PRIVACY_DASHBOARD = "privacy_dashboard"
    const val NOTIFICATION_APP_CONFIG = "notification_app_config"
    const val PROACTIVE_DASHBOARD = "proactive_dashboard"
    const val THREAT_DASHBOARD = "threat_dashboard"
    const val VPN_ONBOARDING = "vpn_onboarding"
    const val VPN_APP_SELECTION = "vpn_app_selection"
    const val VPN_CONFLICT_RESOLUTION = "vpn_conflict_resolution"
    const val VPN_STATS = "vpn_stats"
    const val OPEN_SOURCE_LICENSES = "open_source_licenses"

    fun resultRoute(scanId: Long) = "result/$scanId"
}

/**
 * Top-level navigation host for the PhishGuard app.
 *
 * @param navController Optional nav controller. If not provided, creates one.
 */
@Composable
fun PhishGuardNavHost(
    navController: androidx.navigation.NavHostController = rememberNavController()
) {

    NavHost(
        navController = navController,
        startDestination = Routes.SCANNER
    ) {
        // ── Scanner Screen (S13-T1) ──────────────────────────────────────────
        composable(Routes.SCANNER) {
            com.phishguard.license.ScannerGate {
                ScannerScreen(
                    onNavigateToResult = { scanId ->
                        navController.navigate(Routes.resultRoute(scanId))
                    },
                    onNavigateToSettings = {
                        navController.navigate(Routes.SETTINGS)
                    },
                    onNavigateToHistory = {
                        navController.navigate(Routes.HISTORY)
                    },
                    onNavigateToAllowBlockList = {
                        navController.navigate(Routes.ALLOW_BLOCK_LIST)
                    }
                )
            }
        }

        // ── Result/Warning Screen (S13-T2) ───────────────────────────────────
        composable(
            route = Routes.RESULT,
            arguments = listOf(
                navArgument("scanId") { type = NavType.LongType }
            )
        ) { backStackEntry ->
            val scanId = backStackEntry.arguments?.getLong("scanId") ?: 0L
            ResultScreen(
                scanId = scanId,
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Settings Screen (S13-T6) ─────────────────────────────────────────
        composable(Routes.SETTINGS) {
            SettingsScreen(
                onNavigateBack = { navController.popBackStack() },
                onNavigateToLicense = { navController.navigate(Routes.LICENSE) },
                onNavigateToAppMonitoring = { navController.navigate(Routes.APP_MONITORING) },
                onNavigateToAccessibilityOnboarding = {
                    navController.navigate(Routes.ACCESSIBILITY_ONBOARDING)
                },
                onNavigateToPrivacyDashboard = {
                    navController.navigate(Routes.PRIVACY_DASHBOARD)
                },
                onNavigateToNotificationAppConfig = {
                    navController.navigate(Routes.NOTIFICATION_APP_CONFIG)
                },
                onNavigateToProactiveDashboard = {
                    navController.navigate(Routes.PROACTIVE_DASHBOARD)
                },
                onNavigateToThreatDashboard = {
                    navController.navigate(Routes.THREAT_DASHBOARD)
                },
                onNavigateToOpenSourceLicenses = {
                    navController.navigate(Routes.OPEN_SOURCE_LICENSES)
                }
            )
        }

        // ── History Screen (S13-T6) ──────────────────────────────────────────
        composable(Routes.HISTORY) {
            HistoryScreen(
                onNavigateBack = { navController.popBackStack() },
                onEntryClick = { scanId ->
                    navController.navigate(Routes.resultRoute(scanId))
                }
            )
        }

        // ── Allowlist/Blocklist Screen (S13-T7) ──────────────────────────────
        composable(Routes.ALLOW_BLOCK_LIST) {
            AllowBlockListScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Notification Onboarding Screen (S13-T5) ──────────────────────────
        composable(Routes.NOTIFICATION_ONBOARDING) {
            NotificationOnboardingScreen(
                onNavigateBack = { navController.popBackStack() },
                onMaybeLater = { navController.popBackStack() }
            )
        }

        // ── App Monitoring Screen (S15-T4) ───────────────────────────────────
        composable(Routes.APP_MONITORING) {
            AppMonitoringScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Accessibility Onboarding Screen (S15-T5) ─────────────────────────
        composable(Routes.ACCESSIBILITY_ONBOARDING) {
            AccessibilityOnboardingScreen(
                onNavigateBack = { navController.popBackStack() },
                onMaybeLater = { navController.popBackStack() },
                onNavigateToOverlayPermission = {
                    navController.navigate(Routes.OVERLAY_PERMISSION)
                }
            )
        }

        // ── Overlay Permission Screen (S15-T5) ───────────────────────────────
        composable(Routes.OVERLAY_PERMISSION) {
            OverlayPermissionScreen(
                onNavigateBack = { navController.popBackStack() },
                onSkip = { navController.popBackStack() },
                onFinish = { navController.popBackStack() }
            )
        }

        // ── Privacy Dashboard Screen (S15-T7) ────────────────────────────────
        composable(Routes.PRIVACY_DASHBOARD) {
            PrivacyDashboardScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Notification App Config Screen (S16-T4) ─────────────────────────
        composable(Routes.NOTIFICATION_APP_CONFIG) {
            NotificationAppConfigScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── License Screen ───────────────────────────────────────────────────
        composable(Routes.LICENSE) {
            com.phishguard.license.LicenseScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Open Source Licenses Screen ──────────────────────────────────────
        composable(Routes.OPEN_SOURCE_LICENSES) {
            OpenSourceLicensesScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── Proactive Status Dashboard (S18-T1) ──────────────────────────────
        composable(Routes.PROACTIVE_DASHBOARD) {
            ProactiveStatusDashboard(
                onNavigateToSettings = { navController.navigate(Routes.SETTINGS) },
                onNavigateToAppMonitoring = { navController.navigate(Routes.APP_MONITORING) },
                onNavigateToNotificationConfig = { navController.navigate(Routes.NOTIFICATION_APP_CONFIG) },
                onNavigateToVpnConfig = { navController.navigate(Routes.VPN_APP_SELECTION) },
                onNavigateToPrivacyDashboard = { navController.navigate(Routes.PRIVACY_DASHBOARD) },
                onNavigateToThreatDashboard = { navController.navigate(Routes.THREAT_DASHBOARD) },
                onNavigateToAccessibilityOnboarding = {
                    navController.navigate(Routes.ACCESSIBILITY_ONBOARDING)
                },
                onNavigateToVpnOnboarding = {
                    navController.navigate(Routes.VPN_ONBOARDING)
                }
            )
        }

        // ── Threat Dashboard (S18-T2) ────────────────────────────────────────
        composable(Routes.THREAT_DASHBOARD) {
            ThreatDashboardScreen(
                onNavigateBack = { navController.popBackStack() }
            )
        }

        // ── VPN Onboarding Screen (S17-T3) ───────────────────────────────────
        composable(Routes.VPN_ONBOARDING) {
            val context = LocalContext.current
            VpnOnboardingScreen(
                onBack = { navController.popBackStack() },
                onMaybeLater = { navController.popBackStack() },
                onEnableVpn = {
                    val permissionIntent = android.net.VpnService.prepare(context)
                    if (permissionIntent != null) {
                        context.startActivity(permissionIntent)
                    } else {
                        PhishGuardVpnService.start(context)
                    }
                }
            )
        }

        // ── VPN App Selection Screen (S17-T5) ────────────────────────────────
        composable(Routes.VPN_APP_SELECTION) {
            val context = LocalContext.current
            val selectedApps = remember { mutableStateOf(emptySet<String>()) }
            val apps = remember {
                context.packageManager.getInstalledApplications(0)
                    .associate { appInfo ->
                        appInfo.packageName to context.packageManager.getApplicationLabel(appInfo).toString()
                    }
                    .toSortedMap()
            }
            VpnAppSelectionScreen(
                apps = apps,
                selectedApps = selectedApps.value,
                onToggleApp = { packageName ->
                    selectedApps.value = if (packageName in selectedApps.value) {
                        selectedApps.value - packageName
                    } else {
                        selectedApps.value + packageName
                    }
                },
                onBack = { navController.popBackStack() }
            )
        }

        // ── VPN Conflict Resolution Screen (S17-T6) ──────────────────────────
        composable(Routes.VPN_CONFLICT_RESOLUTION) {
            val context = LocalContext.current
            VpnConflictResolutionScreen(
                conflictResult = VpnConflictResult(
                    hasConflict = true,
                    conflictType = VpnConflictType.ANOTHER_VPN_ACTIVE,
                    description = "Another VPN is active. Android allows only one VPN connection at a time."
                ),
                onReplaceVpn = {
                    context.startActivity(android.content.Intent(android.provider.Settings.ACTION_VPN_SETTINGS))
                },
                onKeepExisting = { navController.popBackStack() },
                onBack = { navController.popBackStack() }
            )
        }

        // ── VPN Stats Screen (S17-T7) ────────────────────────────────────────
        composable(Routes.VPN_STATS) {
            val context = LocalContext.current
            val stats = remember {
                (context.applicationContext as? PhishGuardApp)
                    ?.urlBlockingEngine
                    ?.getStats()
                    ?: BlockingEngineStats(
                        blocklistSize = 0,
                        allowlistSize = 0,
                        unknownDomainPolicy = UnknownDomainPolicy.PASS_THROUGH
                    )
            }
            VpnStatsScreen(
                stats = stats,
                onBack = { navController.popBackStack() },
                onRefresh = {}
            )
        }
    }
}
