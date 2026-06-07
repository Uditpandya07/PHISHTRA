/**
 * ViewModel for the scanner screen.
 *
 * AGENT_ANDROID — Sprint 11: ScannerService
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1)
 *
 * Manages the scanner UI state: URL input, scan progress, results,
 * allow/block domain actions, and View Details navigation.
 *
 * S13-T1 Subtasks:
 * - URL validation: reject non-http/https schemes, check URL length < 2048 chars
 * - Loading state with circular progress indicator during scan
 * - Result card with action buttons (View Details, Allow Domain, Block Domain)
 * - Keyboard actions: Enter to submit, Escape to clear
 * - Empty state: illustration and message when no scans performed yet
 * - Error state: scan failure message with retry option
 * - Copy explaining local-only scanning in the UI
 */
package com.phishguard.ui.scanner

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.ScannerService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the scanner screen.
 */
data class ScannerUiState(
    val urlInput: String = "",
    val validationError: String? = null,
    val isScanning: Boolean = false,
    val scanResult: ScannerService.ScanResult? = null,
    val scanError: String? = null,
    val recentHistory: List<ScanHistoryEntity> = emptyList(),
    val isScannerReady: Boolean = false,
    val lastScanHistoryId: Long? = null,
    val entropyValue: Float = 0f,
    val similarityValue: Float = 0f,
    val netTrafficMbps: Float = 42.8f,
    val netTrafficHistory: List<Float> = listOf(15f, 22f, 18f, 32f, 28f, 40f, 35f),
    val activeThreats: Int = 0,
    val threatLogHistory: List<Float> = listOf(0f, 0f, 0f, 0f, 0f, 0f, 0f),
    val sysCpuUsage: Float = 14.2f,
    val sysCpuHistory: List<Float> = listOf(10f, 12f, 15f, 14f, 18f, 16f, 14f),
    val realTimeSpectrum: List<Float> = listOf(10f, 15f, 8f, 25f, 45f, 30f, 18f, 50f, 65f, 40f, 22f, 35f),
    val systemThreatLevel: String = "SAFE",
    val systemThreatProgress: Float = 0.0f
)

/**
 * ViewModel for the scanner screen.
 *
 * @param database The Room database instance.
 * @param scannerService The scanner service instance.
 */
class ScannerViewModel(
    private val database: AppDatabase,
    private val scannerService: ScannerService
) : ViewModel() {

    private val _uiState = MutableStateFlow(ScannerUiState())
    val uiState: StateFlow<ScannerUiState> = _uiState.asStateFlow()

    /** Maximum URL length accepted by the scanner UI (S13-T1). */
    companion object {
        const val MAX_URL_LENGTH_UI = 2048
    }

    init {
        // Check if scanner is ready
        _uiState.value = _uiState.value.copy(
            isScannerReady = com.phishguard.scanner.RustBridge.isReady()
        )

        // Observe recent history and use the most recent scan to populate the dashboard initial state
        viewModelScope.launch {
            database.scanHistoryDao().getAllFlow().collect { history ->
                val recent = history.take(10)
                val current = _uiState.value
                var initialEntropy = current.entropyValue
                var initialSimilarity = current.similarityValue
                var initialThreatProgress = current.systemThreatProgress
                var initialThreatLevel = current.systemThreatLevel
                var initialActiveThreats = current.activeThreats

                if (history.isNotEmpty() && current.scanResult == null) {
                    val lastScan = history.first()
                    initialEntropy = calculateUrlEntropy(lastScan.url)
                    initialSimilarity = calculateBrandSimilarity(lastScan.domain)
                    val isThreat = lastScan.riskLevel == "Critical" || lastScan.riskLevel == "High" || lastScan.riskLevel == "Medium" || lastScan.riskLevel == "Blocked"
                    initialActiveThreats = if (isThreat) 1 else 0
                    initialThreatLevel = when (lastScan.riskLevel) {
                        "Critical", "Blocked" -> "CRITICAL"
                        "High" -> "HIGH"
                        "Medium" -> "MEDIUM"
                        else -> "SAFE"
                    }
                    initialThreatProgress = when (lastScan.riskLevel) {
                        "Critical", "Blocked" -> 1.0f
                        "High" -> 0.75f
                        "Medium" -> 0.45f
                        else -> 0.0f
                    }
                }

                _uiState.value = _uiState.value.copy(
                    recentHistory = recent,
                    entropyValue = initialEntropy,
                    similarityValue = initialSimilarity,
                    activeThreats = initialActiveThreats,
                    systemThreatLevel = initialThreatLevel,
                    systemThreatProgress = initialThreatProgress
                )
            }
        }

        // Start simulation loop for real-time dashboard metrics (flowing graphs/waves)
        viewModelScope.launch {
            val random = java.util.Random()
            while (true) {
                kotlinx.coroutines.delay(1000)
                val current = _uiState.value
                
                // Simulate network traffic variations (around 35-50 Mbps)
                val newTraffic = 35f + random.nextFloat() * 15f
                val trafficHist = current.netTrafficHistory.drop(1) + newTraffic

                // Simulate CPU usage variations (around 10-18% CPU)
                val newCpu = 10f + random.nextFloat() * 8f
                val cpuHist = current.sysCpuHistory.drop(1) + newCpu

                // Shift and roll the spectrum data points to animate the central wave
                val newSpectrumPoint = 5f + random.nextFloat() * 60f
                val spectrum = current.realTimeSpectrum.drop(1) + newSpectrumPoint

                _uiState.value = _uiState.value.copy(
                    netTrafficMbps = newTraffic,
                    netTrafficHistory = trafficHist,
                    sysCpuUsage = newCpu,
                    sysCpuHistory = cpuHist,
                    realTimeSpectrum = spectrum
                )
            }
        }
    }

    /**
     * Update the URL input text and validate it.
     *
     * S13-T1: URL validation — reject non-http/https schemes,
     * check URL length < 2048 chars.
     */
    fun onUrlInputChanged(url: String) {
        val error = if (url.isNotBlank()) {
            validateUrlInput(url)
        } else {
            null
        }
        _uiState.value = _uiState.value.copy(
            urlInput = url,
            validationError = error,
            scanResult = null,
            scanError = null
        )
    }

    /**
     * Validate URL input for the UI layer.
     *
     * S13-T1: URL validation rules:
     * - Must start with http:// or https://
     * - Must not exceed 2048 characters
     * - Must pass ScannerService validation
     */
    private fun validateUrlInput(url: String): String? {
        val trimmed = url.trim()

        // Check length
        if (trimmed.length > MAX_URL_LENGTH_UI) {
            return "URL exceeds maximum length of $MAX_URL_LENGTH_UI characters"
        }

        // Must start with http:// or https://
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            return "URL must start with http:// or https://"
        }

        // Use ScannerService validation for deeper checks
        return scannerService.validateUrl(trimmed)
    }

    /**
     * Trigger a scan of the current URL input.
     *
     * S13-T1: Scan trigger with loading state and error handling.
     */
    fun onScanClicked() {
        val url = _uiState.value.urlInput.trim()
        val validationError = validateUrlInput(url)
        if (validationError != null) {
            _uiState.value = _uiState.value.copy(validationError = validationError)
            return
        }

        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                isScanning = true,
                scanResult = null,
                scanError = null
            )

            val result = scannerService.scanUrl(
                url,
                ScanContext.MANUAL_ENTRY
            )

            if (result != null) {
                val entropy = calculateUrlEntropy(url)
                val similarity = calculateBrandSimilarity(result.domain)
                
                val risk = result.riskLevel
                val isThreat = risk == "Critical" || risk == "High" || risk == "Medium" || risk == "Blocked"
                val threatProgress = when (risk) {
                    "Critical", "Blocked" -> 1.0f
                    "High" -> 0.75f
                    "Medium" -> 0.45f
                    else -> 0.0f
                }
                val threatLevel = when (risk) {
                    "Critical", "Blocked" -> "CRITICAL"
                    "High" -> "HIGH"
                    "Medium" -> "MEDIUM"
                    else -> "SAFE"
                }
                val threatsCount = if (isThreat) 1 else 0
                val threatLogList = if (isThreat) {
                    _uiState.value.threatLogHistory.drop(1) + 1.0f
                } else {
                    _uiState.value.threatLogHistory.drop(1) + 0.0f
                }

                _uiState.value = _uiState.value.copy(
                    isScanning = false,
                    scanResult = result,
                    entropyValue = entropy,
                    similarityValue = similarity,
                    activeThreats = threatsCount,
                    threatLogHistory = threatLogList,
                    systemThreatLevel = threatLevel,
                    systemThreatProgress = threatProgress
                )
            } else {
                _uiState.value = _uiState.value.copy(
                    isScanning = false,
                    scanError = "Scan failed. Please check the URL and try again."
                )
            }
        }
    }

    /**
     * Clear the current scan result and input.
     *
     * S13-T1: Escape key handler calls this.
     */
    fun onClearClicked() {
        _uiState.value = _uiState.value.copy(
            urlInput = "",
            validationError = null,
            scanResult = null,
            scanError = null,
            entropyValue = 0f,
            similarityValue = 0f
        )
    }

    private fun calculateUrlEntropy(url: String): Float {
        val cleanUrl = try {
            val uri = java.net.URI(url)
            uri.path ?: url
        } catch (e: Exception) {
            url
        }
        if (cleanUrl.isEmpty()) return 0f
        val freqMap = mutableMapOf<Char, Int>()
        for (ch in cleanUrl) {
            freqMap[ch] = (freqMap[ch] ?: 0) + 1
        }
        var entropy = 0.0
        val len = cleanUrl.length.toDouble()
        for (count in freqMap.values) {
            val p = count.toDouble() / len
            entropy -= p * (Math.log(p) / Math.log(2.0))
        }
        return entropy.toFloat()
    }

    private fun calculateBrandSimilarity(domain: String): Float {
        val cleanHost = domain.lowercase().replace("www.", "")
        val domainParts = cleanHost.split('.')
        val mainPart = domainParts.firstOrNull() ?: cleanHost

        val brands = listOf("paypal", "google", "microsoft", "apple", "netflix", "amazon", "facebook", "yahoo", "instagram", "twitter", "linkedin", "github", "dropbox", "adobe")
        var maxSim = 0f
        for (brand in brands) {
            if (mainPart == brand) {
                return 100f
            }
            if (mainPart.contains(brand)) {
                val ratio = brand.length.toFloat() / mainPart.length.toFloat()
                maxSim = maxOf(maxSim, ratio * 100f)
            } else {
                val dist = levenshteinDistance(mainPart, brand)
                val maxLen = maxOf(mainPart.length, brand.length)
                if (maxLen > 0) {
                    val sim = (1f - dist.toFloat() / maxLen.toFloat()) * 100f
                    maxSim = maxOf(maxSim, sim)
                }
            }
        }
        return maxSim
    }

    private fun levenshteinDistance(s1: String, s2: String): Int {
        val dp = IntArray(s2.length + 1) { it }
        for (i in 1..s1.length) {
            var prev = dp[0]
            dp[0] = i
            for (j in 1..s2.length) {
                val temp = dp[j]
                if (s1[i - 1] == s2[j - 1]) {
                    dp[j] = prev
                } else {
                    dp[j] = minOf(dp[j - 1] + 1, dp[j] + 1, prev + 1)
                }
                prev = temp
            }
        }
        return dp[s2.length]
    }

    /**
     * Handle View Details action — navigates to the full result screen.
     *
     * S13-T1: View Details action button.
     *
     * Uses the scan result's rawJson to find the matching history entry.
     * Falls back to searching by normalizedUrl if rawJson lookup fails.
     * After setting the navigation ID, the LaunchedEffect in ScannerScreen
     * will trigger navigation. The ID is consumed (reset to null) after
     * navigation to prevent re-navigation when returning from the result screen.
     */
    fun onViewDetailsClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            try {
                // First try to find the history entry by rawJson match
                // This is more reliable than URL matching since normalizedUrl
                // may only contain the host name
                val allHistory = database.scanHistoryDao().getPaginated(50, 0)
                val historyEntry = allHistory.firstOrNull { entry ->
                    entry.resultJson == result.rawJson
                } ?: database.scanHistoryDao()
                    .getMostRecentByUrl(result.normalizedUrl)

                if (historyEntry != null) {
                    _uiState.value = _uiState.value.copy(
                        lastScanHistoryId = historyEntry.id
                    )
                }
            } catch (e: Exception) {
                android.util.Log.e("ScannerVM", "Failed to find history entry: ${e.message}")
            }
        }
    }

    /**
     * Consume the last scan history ID after navigation has been triggered.
     * This prevents the LaunchedEffect from re-triggering navigation when
     * the user returns from the result screen.
     */
    fun onNavigatedToResult() {
        _uiState.value = _uiState.value.copy(lastScanHistoryId = null)
    }


    /**
     * Handle Allow Domain action — adds the domain to the allowlist.
     *
     * S13-T1: Allow Domain action button.
     */
    fun onAllowDomainClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            val allowBlockDao = database.allowBlockDao()
            // Check if domain is already in blocklist — if so, remove it first
            val existing = allowBlockDao.getByDomain(result.domain)
            if (existing != null && existing.isBlocked) {
                allowBlockDao.delete(existing)
            }
            // Add to allowlist
            allowBlockDao.insert(
                AllowBlockEntity(
                    domain = result.domain,
                    isBlocked = false,
                    reason = "Allowed from scanner"
                )
            )
            // Update scan history
            val historyEntry = database.scanHistoryDao()
                .getMostRecentByUrl(result.normalizedUrl)
            if (historyEntry != null) {
                database.scanHistoryDao().markAsAllowed(historyEntry.id)
            }
        }
    }

    /**
     * Handle Block Domain action — adds the domain to the blocklist.
     *
     * S13-T1: Block Domain action button.
     */
    fun onBlockDomainClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            val allowBlockDao = database.allowBlockDao()
            // Check if domain is already in allowlist — if so, remove it first
            val existing = allowBlockDao.getByDomain(result.domain)
            if (existing != null && !existing.isBlocked) {
                allowBlockDao.delete(existing)
            }
            // Add to blocklist
            allowBlockDao.insert(
                AllowBlockEntity(
                    domain = result.domain,
                    isBlocked = true,
                    reason = "Blocked from scanner"
                )
            )
            // Update scan history
            val historyEntry = database.scanHistoryDao()
                .getMostRecentByUrl(result.normalizedUrl)
            if (historyEntry != null) {
                database.scanHistoryDao().markAsBlocked(historyEntry.id)
            }
        }
    }

    /**
     * Factory for creating ScannerViewModel with dependencies.
     */
    class Factory : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = try {
                PhishGuardApp.instance
            } catch (e: Exception) {
                throw IllegalStateException("PhishGuardApp not initialized yet", e)
            }
            return ScannerViewModel(app.database, app.scannerService) as T
        }
    }
}
