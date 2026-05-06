/**
 * Room DAO for per-app screen monitoring configuration.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Provides CRUD operations for the `app_monitoring_config` table.
 * This table stores per-app settings for the Accessibility Service screen monitoring.
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.phishguard.data.entity.AppMonitoringConfig
import kotlinx.coroutines.flow.Flow

@Dao
interface AppMonitoringDao {

    // ── Insert / Update ─────────────────────────────────────────────────────────

    /** Insert or replace an app monitoring config entry. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setConfig(config: AppMonitoringConfig)

    /** Insert or replace multiple app monitoring config entries. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setConfigs(configs: List<AppMonitoringConfig>)

    // ── Query ───────────────────────────────────────────────────────────────────

    /** Get config for a specific package. */
    @Query("SELECT * FROM app_monitoring_config WHERE package_name = :packageName LIMIT 1")
    suspend fun getConfig(packageName: String): AppMonitoringConfig?

    /** Get config for a specific package as a Flow. */
    @Query("SELECT * FROM app_monitoring_config WHERE package_name = :packageName LIMIT 1")
    fun getConfigFlow(packageName: String): Flow<AppMonitoringConfig?>

    /** Get all app monitoring configs as a Flow. */
    @Query("SELECT * FROM app_monitoring_config ORDER BY app_display_name ASC")
    fun getAllConfigsFlow(): Flow<List<AppMonitoringConfig>>

    /** Get all app monitoring configs (non-Flow). */
    @Query("SELECT * FROM app_monitoring_config ORDER BY app_display_name ASC")
    suspend fun getAllConfigs(): List<AppMonitoringConfig>

    /** Get configs for apps where monitoring is enabled. */
    @Query("SELECT * FROM app_monitoring_config WHERE monitoring_enabled = 1 ORDER BY app_display_name ASC")
    fun getEnabledConfigsFlow(): Flow<List<AppMonitoringConfig>>

    /** Get configs for apps where monitoring is enabled (non-Flow). */
    @Query("SELECT * FROM app_monitoring_config WHERE monitoring_enabled = 1 ORDER BY app_display_name ASC")
    suspend fun getEnabledConfigs(): List<AppMonitoringConfig>

    /** Get configs for sensitive apps (auto-excluded). */
    @Query("SELECT * FROM app_monitoring_config WHERE is_sensitive_app = 1 ORDER BY app_display_name ASC")
    fun getSensitiveAppConfigsFlow(): Flow<List<AppMonitoringConfig>>

    /** Get configs for recommended apps. */
    @Query("SELECT * FROM app_monitoring_config WHERE is_recommended = 1 ORDER BY app_display_name ASC")
    fun getRecommendedConfigsFlow(): Flow<List<AppMonitoringConfig>>

    /** Get configs for system apps. */
    @Query("SELECT * FROM app_monitoring_config WHERE is_system_app = 1 ORDER BY app_display_name ASC")
    fun getSystemAppConfigsFlow(): Flow<List<AppMonitoringConfig>>

    /** Search configs by app display name or package name. */
    @Query("""
        SELECT * FROM app_monitoring_config 
        WHERE app_display_name LIKE '%' || :query || '%' 
           OR package_name LIKE '%' || :query || '%' 
        ORDER BY app_display_name ASC
    """)
    fun searchConfigsFlow(query: String): Flow<List<AppMonitoringConfig>>

    /** Get count of enabled apps. */
    @Query("SELECT COUNT(*) FROM app_monitoring_config WHERE monitoring_enabled = 1")
    suspend fun getEnabledCount(): Int

    /** Get count of monitored apps (enabled and not sensitive). */
    @Query("SELECT COUNT(*) FROM app_monitoring_config WHERE monitoring_enabled = 1 AND is_sensitive_app = 0")
    suspend fun getMonitoredCount(): Int

    /** Get total count of apps in config. */
    @Query("SELECT COUNT(*) FROM app_monitoring_config")
    suspend fun getTotalCount(): Int

    // ── Update ──────────────────────────────────────────────────────────────────

    /** Update monitoring enabled state for a package. */
    @Query("UPDATE app_monitoring_config SET monitoring_enabled = :enabled WHERE package_name = :packageName")
    suspend fun setMonitoringEnabled(packageName: String, enabled: Boolean)

    /** Update badge display enabled state for a package. */
    @Query("UPDATE app_monitoring_config SET badge_display_enabled = :enabled WHERE package_name = :packageName")
    suspend fun setBadgeDisplayEnabled(packageName: String, enabled: Boolean)

    /** Update last scan timestamp for a package. */
    @Query("UPDATE app_monitoring_config SET last_scan_timestamp = :timestamp WHERE package_name = :packageName")
    suspend fun updateLastScanTimestamp(packageName: String, timestamp: Long)

    /** Enable monitoring for all non-sensitive, non-system apps (also enables badge display). */
    @Query("UPDATE app_monitoring_config SET monitoring_enabled = 1, badge_display_enabled = 1 WHERE is_sensitive_app = 0 AND is_system_app = 0")
    suspend fun enableAllNonSensitiveApps()

    /** Disable monitoring for all apps (also disables badge display). */
    @Query("UPDATE app_monitoring_config SET monitoring_enabled = 0, badge_display_enabled = 0")
    suspend fun disableAllApps()

    // ── Delete ──────────────────────────────────────────────────────────────────

    /** Delete config for a specific package. */
    @Query("DELETE FROM app_monitoring_config WHERE package_name = :packageName")
    suspend fun deleteConfig(packageName: String)

    /** Delete configs for packages that are no longer installed. */
    @Query("DELETE FROM app_monitoring_config WHERE package_name NOT IN (:installedPackages)")
    suspend fun deleteUninstalledApps(installedPackages: List<String>)

    /** Delete all configs. */
    @Query("DELETE FROM app_monitoring_config")
    suspend fun deleteAll()
}
