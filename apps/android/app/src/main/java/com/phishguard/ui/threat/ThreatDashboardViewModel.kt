/**
 * ViewModel for the unified threat dashboard.
 *
 * AGENT_ANDROID — Sprint 18: Unified threat dashboard (S18-T2)
 *
 * Manages threat data aggregation from all proactive features,
 * filtering, statistics, and export functionality.
 */
package com.phishguard.ui.threat

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.data.AppDatabase
import com.phishguard.data.dao.ThreatHistoryDao
import com.phishguard.data.entity.ThreatHistoryEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * UI state for the threat dashboard.
 */
data class ThreatDashboardUiState(
    val isLoading: Boolean = true,
    val error: String? = null,

    // Summary cards
    val threatsBlockedToday: Int = 0,
    val urlsScannedToday: Int = 0,
    val activeProtections: Int = 0,
    val domainsInBlocklist: Int = 0,

    // Threat timeline
    val threats: List<ThreatHistoryEntity> = emptyList(),
    val totalThreatCount: Int = 0,
    val currentPage: Int = 0,
    val hasMore: Boolean = false,
    val isLoadingMore: Boolean = false,

    // Filter state
    val filterSource: String? = null,
    val filterRiskLevel: String? = null,
    val filterDateRange: Pair<Long, Long>? = null,
    val filterAppPackage: String? = null,
    val searchQuery: String? = null,

    // Statistics
    val threatsBySource: List<ThreatHistoryDao.SourceCount> = emptyList(),
    val threatsByRiskLevel: List<ThreatHistoryDao.RiskLevelCount> = emptyList(),
    val threatsByDay: List<ThreatHistoryDao.DayCount> = emptyList(),
    val distinctSourceApps: List<ThreatHistoryDao.SourceAppInfo> = emptyList(),

    // Export
    val isExporting: Boolean = false,
    val exportResult: String? = null
)

/**
 * ViewModel for the unified threat dashboard.
 */
class ThreatDashboardViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val db = AppDatabase.create(application)
    private val threatHistoryDao: ThreatHistoryDao = db.threatHistoryDao()

    private val _uiState = MutableStateFlow(ThreatDashboardUiState())
    val uiState: StateFlow<ThreatDashboardUiState> = _uiState.asStateFlow()

    companion object {
        private const val PAGE_SIZE = 50
    }

    init {
        loadDashboard()
    }

    /**
     * Load all dashboard data.
     */
    fun loadDashboard() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)
            try {
                val now = System.currentTimeMillis()
                val calendar = Calendar.getInstance()
                calendar.set(Calendar.HOUR_OF_DAY, 0)
                calendar.set(Calendar.MINUTE, 0)
                calendar.set(Calendar.SECOND, 0)
                calendar.set(Calendar.MILLISECOND, 0)
                val todayStart = calendar.timeInMillis

                val sevenDaysAgo = now - 7L * 24 * 60 * 60 * 1000
                val thirtyDaysAgo = now - 30L * 24 * 60 * 60 * 1000

                val threatsBlockedToday = threatHistoryDao.getCountSince(todayStart)
                val totalThreatCount = threatHistoryDao.getCount()
                val threatsBySource = threatHistoryDao.getThreatCountsBySource()
                val threatsByRiskLevel = threatHistoryDao.getThreatCountsByRiskLevel()
                val threatsByDay = threatHistoryDao.getThreatCountsByDay(thirtyDaysAgo)
                val distinctSourceApps = threatHistoryDao.getDistinctSourceApps()

                // Load first page
                val threats = threatHistoryDao.getPaginated(PAGE_SIZE, 0)

                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    threatsBlockedToday = threatsBlockedToday,
                    urlsScannedToday = totalThreatCount,
                    threats = threats,
                    totalThreatCount = totalThreatCount,
                    hasMore = threats.size >= PAGE_SIZE,
                    threatsBySource = threatsBySource,
                    threatsByRiskLevel = threatsByRiskLevel,
                    threatsByDay = threatsByDay,
                    distinctSourceApps = distinctSourceApps
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = "Failed to load dashboard: ${e.message}"
                )
            }
        }
    }

    /**
     * Load the next page of threats.
     */
    fun loadNextPage() {
        val state = _uiState.value
        if (state.isLoadingMore || !state.hasMore) return

        viewModelScope.launch {
            _uiState.value = state.copy(isLoadingMore = true)
            try {
                val nextPage = state.currentPage + 1
                val offset = nextPage * PAGE_SIZE
                val moreThreats = threatHistoryDao.getPaginated(PAGE_SIZE, offset)
                _uiState.value = _uiState.value.copy(
                    threats = _uiState.value.threats + moreThreats,
                    currentPage = nextPage,
                    hasMore = moreThreats.size >= PAGE_SIZE,
                    isLoadingMore = false
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(isLoadingMore = false)
            }
        }
    }

    /**
     * Set the source filter.
     */
    fun setFilterSource(source: String?) {
        _uiState.value = _uiState.value.copy(filterSource = source)
        applyFilters()
    }

    /**
     * Set the risk level filter.
     */
    fun setFilterRiskLevel(riskLevel: String?) {
        _uiState.value = _uiState.value.copy(filterRiskLevel = riskLevel)
        applyFilters()
    }

    /**
     * Set the date range filter.
     */
    fun setFilterDateRange(start: Long?, end: Long?) {
        _uiState.value = _uiState.value.copy(
            filterDateRange = if (start != null && end != null) Pair(start, end) else null
        )
        applyFilters()
    }

    /**
     * Set the app package filter.
     */
    fun setFilterAppPackage(packageName: String?) {
        _uiState.value = _uiState.value.copy(filterAppPackage = packageName)
        applyFilters()
    }

    /**
     * Set the search query.
     */
    fun setSearchQuery(query: String?) {
        _uiState.value = _uiState.value.copy(searchQuery = query)
        applyFilters()
    }

    /**
     * Clear all filters.
     */
    fun clearFilters() {
        _uiState.value = _uiState.value.copy(
            filterSource = null,
            filterRiskLevel = null,
            filterDateRange = null,
            filterAppPackage = null,
            searchQuery = null
        )
        applyFilters()
    }

    /**
     * Apply current filters and reload threats.
     */
    private fun applyFilters() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, currentPage = 0)
            try {
                val state = _uiState.value
                val threats: List<ThreatHistoryEntity>
                val totalCount: Int

                when {
                    state.searchQuery != null -> {
                        threats = threatHistoryDao.searchByDomain(state.searchQuery, PAGE_SIZE, 0)
                        totalCount = threats.size
                    }
                    state.filterSource != null -> {
                        threats = threatHistoryDao.getBySource(state.filterSource, PAGE_SIZE, 0)
                        totalCount = threatHistoryDao.getCountBySource(state.filterSource)
                    }
                    state.filterRiskLevel != null -> {
                        threats = threatHistoryDao.getByRiskLevel(state.filterRiskLevel, PAGE_SIZE, 0)
                        totalCount = threatHistoryDao.getCountByRiskLevel(state.filterRiskLevel)
                    }
                    state.filterAppPackage != null -> {
                        threats = threatHistoryDao.getBySourceApp(state.filterAppPackage, PAGE_SIZE, 0)
                        totalCount = threats.size
                    }
                    state.filterDateRange != null -> {
                        val (start, end) = state.filterDateRange
                        threats = threatHistoryDao.getByDateRange(start, end, PAGE_SIZE, 0)
                        totalCount = threats.size
                    }
                    else -> {
                        threats = threatHistoryDao.getPaginated(PAGE_SIZE, 0)
                        totalCount = threatHistoryDao.getCount()
                    }
                }

                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    threats = threats,
                    totalThreatCount = totalCount,
                    hasMore = threats.size >= PAGE_SIZE
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = "Failed to apply filters: ${e.message}"
                )
            }
        }
    }

    /**
     * Export threat data as a redacted JSON file.
     */
    fun exportThreatData() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isExporting = true, exportResult = null)
            try {
                val state = _uiState.value
                val allThreats = threatHistoryDao.getPaginated(Int.MAX_VALUE, 0)

                val jsonArray = JSONArray()
                for (threat in allThreats) {
                    val obj = JSONObject()
                    obj.put("id", threat.id)
                    obj.put("domain", threat.domain)
                    obj.put("risk_level", threat.riskLevel)
                    obj.put("risk_score", threat.riskScore)
                    obj.put("source", threat.source)
                    obj.put("action_taken", threat.actionTaken)
                    obj.put("source_app_name", threat.sourceAppName ?: JSONObject.NULL)
                    obj.put("rule_match_count", threat.ruleMatchCount)
                    obj.put("detected_at", threat.detectedAt)
                    obj.put("is_viewed", threat.isViewed)
                    obj.put("is_allowed", threat.isAllowed)
                    obj.put("is_blocked", threat.isBlocked)
                    // URL is redacted for privacy
                    obj.put("url", "[REDACTED]")
                    jsonArray.put(obj)
                }

                val exportJson = JSONObject()
                exportJson.put("export_timestamp", System.currentTimeMillis())
                exportJson.put("export_date", SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date()))
                exportJson.put("app_version", "1.0.0-beta")
                exportJson.put("total_threats", allThreats.size)
                exportJson.put("threats_by_source", JSONObject().apply {
                    for (sc in state.threatsBySource) {
                        put(sc.source, sc.count)
                    }
                })
                exportJson.put("threats_by_risk_level", JSONObject().apply {
                    for (rc in state.threatsByRiskLevel) {
                        put(rc.risk_level, rc.count)
                    }
                })
                exportJson.put("threats", jsonArray)

                // Write to file
                val context = getApplication<Application>()
                val exportDir = File(context.cacheDir, "exports")
                exportDir.mkdirs()
                val exportFile = File(exportDir, "threat_data_export.json")
                exportFile.writeText(exportJson.toString(2))

                _uiState.value = _uiState.value.copy(
                    isExporting = false,
                    exportResult = exportFile.absolutePath
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isExporting = false,
                    exportResult = "Export failed: ${e.message}"
                )
            }
        }
    }

    /**
     * Clear the export result message.
     */
    fun clearExportResult() {
        _uiState.value = _uiState.value.copy(exportResult = null)
    }

    /**
     * Mark a threat as viewed.
     */
    fun markAsViewed(threatId: Long) {
        viewModelScope.launch {
            threatHistoryDao.markAsViewed(threatId)
        }
    }

    /**
     * Mark a threat as allowed.
     */
    fun markAsAllowed(threatId: Long) {
        viewModelScope.launch {
            threatHistoryDao.markAsAllowed(threatId)
        }
    }

    /**
     * Mark a threat as blocked.
     */
    fun markAsBlocked(threatId: Long) {
        viewModelScope.launch {
            threatHistoryDao.markAsBlocked(threatId)
        }
    }

    /**
     * Delete all threat history.
     */
    fun deleteAllThreats() {
        viewModelScope.launch {
            threatHistoryDao.deleteAll()
            loadDashboard()
        }
    }
}
