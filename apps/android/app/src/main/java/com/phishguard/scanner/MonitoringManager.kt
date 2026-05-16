package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.util.Log
import com.phishguard.PhishGuardApp

/**
 * Manages app monitoring state, inclusive/exclusive package lists, and system state monitors.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Decoupling (Issue 5)
 */
class MonitoringManager(private val context: Context) {
    private val TAG = "MonitoringManager"
    
    private val optOutPackages = mutableSetOf<String>()
    private val sensitiveAppPackages = mutableSetOf<String>()
    private val relevantAppPackages = mutableSetOf<String>()
    
    val adaptiveScheduler = AdaptiveScanScheduler(context)
    val cpuMonitor = AccessibilityCpuMonitor()
    
    private var dozeReceiver: BroadcastReceiver? = null
    private var screenStateReceiver: BroadcastReceiver? = null
    
    suspend fun start() {
        adaptiveScheduler.start()
        cpuMonitor.start(stateCallback = { _, _ -> }, highCpuCallback = { _, _ -> })
        registerDozeReceiver()
        registerScreenStateReceiver()
        loadSensitiveAppPackages()
        loadRelevantAppPackages()
        loadOptOutPackages()
    }
    
    fun stop() {
        adaptiveScheduler.stop()
        cpuMonitor.stop()
        unregisterReceivers()
    }

    fun isAllowed(packageName: String): Boolean {
        if (packageName == context.packageName) return false
        if (packageName in optOutPackages) {
            Log.d(TAG, "Package $packageName is opted out")
            return false
        }
        if (packageName in sensitiveAppPackages) {
            Log.d(TAG, "Package $packageName is sensitive")
            return false
        }
        if (packageName == "com.android.systemui") return false
        
        if (cpuMonitor.isCpuHigh()) {
            Log.w(TAG, "CPU is high (${cpuMonitor.getAverageCpuUsage()}%), pausing scan for $packageName")
            return false
        }
        
        return true
    }

    fun setOptOutPackages(packages: Set<String>) {
        optOutPackages.clear()
        optOutPackages.addAll(packages)
    }

    private fun loadSensitiveAppPackages() {
        // Banking and financial services
        val sensitivePatterns = listOf(
            ".bank.", "banking", ".wallet.", ".password.", ".vault.",
            ".authenticator.", ".2fa.", ".otp.",
            "com.android.settings", "com.google.android.gms",
            "com.google.android.apps.walletnfcrel"
        )

        try {
            val pm = context.packageManager
            val installedPackages = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            for (app in installedPackages) {
                val pkgName = app.packageName.lowercase()
                if (sensitivePatterns.any { pkgName.contains(it) }) {
                    sensitiveAppPackages.add(app.packageName)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to detect sensitive apps: ${e.message}")
        }
    }

    private fun loadRelevantAppPackages() {
        // Common messaging, email, browser, and social apps
        relevantAppPackages.addAll(listOf(
            "com.whatsapp", "org.telegram.messenger", "com.facebook.orca",
            "com.google.android.gm", "com.android.chrome", "com.instagram.android",
            "com.twitter.android", "com.linkedin.android", "com.microsoft.teams", "com.slack"
        ))
        // ... more can be added, but keeping it concise for now as per audit scope
    }

    private fun registerDozeReceiver() {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        dozeReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action == PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED) {
                    if (powerManager.isDeviceIdleMode) {
                        adaptiveScheduler.notifyDozeModeEntered()
                    } else {
                        adaptiveScheduler.notifyDozeModeExited()
                    }
                }
            }
        }
        context.registerReceiver(dozeReceiver, IntentFilter(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED))
    }

    private fun registerScreenStateReceiver() {
        screenStateReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                when (intent.action) {
                    Intent.ACTION_SCREEN_ON -> adaptiveScheduler.notifyScreenOn()
                    Intent.ACTION_SCREEN_OFF -> adaptiveScheduler.notifyScreenOff()
                }
            }
        }
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        context.registerReceiver(screenStateReceiver, filter)
    }

    private suspend fun loadOptOutPackages() {
        try {
            val app = PhishGuardApp.instance
            val settingsDao = app.database.settingsDao()
            val optOutString = settingsDao.getString("screen_monitoring_opt_out_packages", "")
            optOutPackages.clear()
            if (optOutString.isNotBlank()) {
                optOutPackages.addAll(optOutString.split(",").map { it.trim() }.filter { it.isNotBlank() })
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to load opt-outs: ${e.message}")
        }
    }

    private fun unregisterReceivers() {
        dozeReceiver?.let { context.unregisterReceiver(it) }
        screenStateReceiver?.let { context.unregisterReceiver(it) }
    }
}
