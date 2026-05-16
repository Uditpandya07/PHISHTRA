package com.phishguard.scanner

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Isolated worker that monitors the health of background scanning components.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Decoupling (Issue 5)
 */
class WatchdogWorker(
    private val context: Context,
    private val scope: CoroutineScope,
    private val healthChecks: List<() -> Long>
) {
    private val TAG = "WatchdogWorker"
    private var watchdogJob: Job? = null

    fun start() {
        watchdogJob?.cancel()
        watchdogJob = scope.launch {
            while (isActive) {
                delay(30000) // Check every 30 seconds
                checkHealth()
            }
        }
    }

    fun stop() {
        watchdogJob?.cancel()
    }

    private fun checkHealth() {
        val now = System.currentTimeMillis()
        healthChecks.forEach { check ->
            val lastHeartbeat = check()
            if (now - lastHeartbeat > 60000) { // 1 minute timeout
                Log.w(TAG, "Component heartbeat timeout detected! ($lastHeartbeat)")
                // In a real production app, we might trigger a component reset or telemetry alert
            }
        }
    }
}
