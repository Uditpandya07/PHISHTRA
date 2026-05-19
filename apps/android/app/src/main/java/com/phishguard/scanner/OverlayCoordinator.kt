package com.phishguard.scanner

import android.content.Context
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.CoroutineScope
import java.util.concurrent.ConcurrentHashMap

/**
 * Isolated coordinator for overlay state and threat scanning workflows.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Decoupling (Issue 5)
 */
class OverlayCoordinator(
    private val context: Context,
    private val scope: CoroutineScope,
    private val scannerService: ScannerService,
    private val nodeParser: AccessibilityNodeParser
) {
    private val TAG = "OverlayCoordinator"
    
    /** Cache of scan results to enable instant badge display. */
    private val scanResultCache = ConcurrentHashMap<String, ScannerService.ScanResult>()
    
    private val extractionWorker = ThreatExtractionWorker(nodeParser)
    private val dispatchWorker = OverlayDispatchWorker(context)
    
    /** Analysis worker with callback to dispatch results once ready. */
    private val analysisWorker = ThreatAnalysisWorker(scope, scannerService, scanResultCache) { urls, results ->
        dispatchWorker.dispatch(urls, results)
        
        // Notify the ProactiveFeatureCoordinator of new results so the VPN blocklist can be updated (S18-T1)
        results.forEachIndexed { index, result ->
            if (result != null) {
                PhishGuardApp.instance.proactiveFeatureCoordinator?.onScanResult(
                    urls[index].url, 
                    result, 
                    com.phishguard.scanner.FeatureSource.SCREEN_MONITOR,
                    urls[index].sourcePackage
                )
            }
        }
    }

    /**
     * Entry point for screen content processing.
     * Decouples the scanning pipeline from the accessibility service lifecycle.
     */
    fun processScreenContent(rootNode: AccessibilityNodeInfo, packageName: String) {
        try {
            Log.d(TAG, "Processing screen content for $packageName")
            if (packageName == context.packageName) {
                Log.d(TAG, "Ignoring screen content for PhishGuard app itself")
                dispatchWorker.dispatch(emptyList(), emptyList(), force = true)
                return
            }
            // 1. Extraction (Immediate)
            val urls = extractionWorker.extractUrls(rootNode, packageName)
            Log.d(TAG, "Extracted ${urls.size} URLs from $packageName")
            if (urls.isEmpty()) {
                dispatchWorker.dispatch(emptyList(), emptyList(), force = true)
                return
            }

            // 2. Initial Dispatch (Using cached results for zero-latency visual anchoring)
            val currentResults = urls.map { pos -> scanResultCache[pos.url.lowercase()] }
            dispatchWorker.dispatch(urls, currentResults)

            // Notify ProactiveFeatureCoordinator for cached results so browser navigation is blocked instantly
            urls.forEachIndexed { index, pos ->
                val cached = currentResults[index]
                if (cached != null) {
                    PhishGuardApp.instance.proactiveFeatureCoordinator?.onScanResult(
                        pos.url,
                        cached,
                        com.phishguard.scanner.FeatureSource.SCREEN_MONITOR,
                        pos.sourcePackage
                    )
                }
            }

            // 3. Background Analysis (Debounced scanning)
            val urlsToScan = urls.filter { scanResultCache[it.url.lowercase()] == null }
            if (urlsToScan.isNotEmpty()) {
                analysisWorker.analyze(urlsToScan, packageName)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error processing screen content", e)
        }
    }

    fun getScanResultCache() = scanResultCache
    
    fun getAnalysisHeartbeat() = analysisWorker.getHeartbeat()
    
    fun clearCache() {
        scanResultCache.clear()
    }
    
    /**
     * Enforce cache size limits to prevent memory leaks.
     */
    fun enforceCacheLimits() {
        if (scanResultCache.size > 1000) {
            val keys = scanResultCache.keys()
            if (keys.hasMoreElements()) {
                scanResultCache.remove(keys.nextElement())
            }
        }
    }
}
