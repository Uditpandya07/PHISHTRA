package com.phishguard.scanner

import android.util.Log
import kotlinx.coroutines.*
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * Orchestrates the background threat analysis via ScannerService.
 * Implements debouncing for background scanning to prevent binder saturation.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Split (Issue 7)
 */
class ThreatAnalysisWorker(
    private val scope: CoroutineScope,
    private val scannerService: ScannerService,
    private val scanResultCache: ConcurrentHashMap<String, ScannerService.ScanResult>,
    private val onResultsReady: (List<ScreenUrlPosition>, List<ScannerService.ScanResult?>) -> Unit
) {
    private val pendingScanUrls = java.util.Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
    private val lastHeartbeat = AtomicLong(System.currentTimeMillis())

    fun analyze(urls: List<ScreenUrlPosition>, packageName: String) {
        lastHeartbeat.set(System.currentTimeMillis())
        
        val urlsToScan = urls.filter { it.url.lowercase() !in pendingScanUrls && scanResultCache[it.url.lowercase()] == null }
        if (urlsToScan.isEmpty()) return

        val urlStrings = urlsToScan.map { it.url }
        urlStrings.forEach { pendingScanUrls.add(it.lowercase()) }

        scope.launch {
            // Debounce for background scanning (Issue 2)
            delay(300) 
            
            val results = withTimeoutOrNull(5000) {
                scannerService.scanBatch(urlStrings, ScanContext.BACKGROUND)
            } ?: List(urlStrings.size) { null }

            results.forEachIndexed { index, result ->
                val urlLower = urlStrings[index].lowercase()
                pendingScanUrls.remove(urlLower)
                if (result != null) {
                    scanResultCache[urlLower] = result
                    val isThreat = result.riskLevel.uppercase() != "SAFE" && result.riskLevel.uppercase() != "ALLOWED"
                    com.phishguard.PhishGuardApp.instance.screenContentPrivacyManager.recordScanResult(isThreat)
                }
            }
            
            onResultsReady(urlsToScan, results)
        }
    }
    
    fun getHeartbeat(): Long = lastHeartbeat.get()
}
