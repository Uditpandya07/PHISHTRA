/**
 * Room DAO for per-app notification scanning configuration.
 *
 * AGENT_ANDROID — Sprint 16: Per-app notification scanning configuration (S16-T4)
 *
 * Provides CRUD operations for the `notification_app_config` table.
 * This table stores per-app settings for the Notification Listener Service.
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.phishguard.data.entity.NotificationAppConfig
import kotlinx.coroutines.flow.Flow

@Dao
interface NotificationAppDao {

    // ── Insert / Update ─────────────────────────────────────────────────────────

    /** Insert or replace a notification app config entry. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setConfig(config: NotificationAppConfig)

    /** Insert or replace multiple notification app config entries. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setConfigs(configs: List<NotificationAppConfig>)

    // ── Query ───────────────────────────────────────────────────────────────────

    /** Get config for a specific package. */
    @Query("SELECT * FROM notification_app_config WHERE package_name = :packageName LIMIT 1")
    suspend fun getConfig(packageName: String): NotificationAppConfig?

    /** Get config for a specific package as a Flow. */
    @Query("SELECT * FROM notification_app_config WHERE package_name = :packageName LIMIT 1")
    fun getConfigFlow(packageName: String): Flow<NotificationAppConfig?>

    /** Get all notification app configs as a Flow. */
    @Query("SELECT * FROM notification_app_config ORDER BY app_display_name ASC")
    fun getAllConfigsFlow(): Flow<List<NotificationAppConfig>>

    /** Get all notification app configs (non-Flow). */
    @Query("SELECT * FROM notification_app_config ORDER BY app_display_name ASC")
    suspend fun getAllConfigs(): List<NotificationAppConfig>

    /** Get configs for apps where scanning is enabled. */
    @Query("SELECT * FROM notification_app_config WHERE scanning_enabled = 1 ORDER BY app_display_name ASC")
    fun getEnabledConfigsFlow(): Flow<List<NotificationAppConfig>>

    /** Get configs for apps where scanning is enabled (non-Flow). */
    @Query("SELECT * FROM notification_app_config WHERE scanning_enabled = 1 ORDER BY app_display_name ASC")
    suspend fun getEnabledConfigs(): List<NotificationAppConfig>

    /** Get configs for recommended apps. */
    @Query("SELECT * FROM notification_app_config WHERE is_recommended = 1 ORDER BY app_display_name ASC")
    fun getRecommendedConfigsFlow(): Flow<List<NotificationAppConfig>>

    /** Get configs for system apps. */
    @Query("SELECT * FROM notification_app_config WHERE is_system_app = 1 ORDER BY app_display_name ASC")
    fun getSystemAppConfigsFlow(): Flow<List<NotificationAppConfig>>

    /** Search configs by app display name or package name. */
    @Query("""
        SELECT * FROM notification_app_config 
        WHERE app_display_name LIKE '%' || :query || '%' 
           OR package_name LIKE '%' || :query || '%' 
        ORDER BY app_display_name ASC
    """)
    fun searchConfigsFlow(query: String): Flow<List<NotificationAppConfig>>

    /** Get count of enabled apps. */
    @Query("SELECT COUNT(*) FROM notification_app_config WHERE scanning_enabled = 1")
    suspend fun getEnabledCount(): Int

    /** Get total count of apps in config. */
    @Query("SELECT COUNT(*) FROM notification_app_config")
    suspend fun getTotalCount(): Int

    // ── Update ──────────────────────────────────────────────────────────────────

    /** Update scanning enabled state for a package. */
    @Query("UPDATE notification_app_config SET scanning_enabled = :enabled WHERE package_name = :packageName")
    suspend fun setScanningEnabled(packageName: String, enabled: Boolean)

    /** Update warning notifications enabled state for a package. */
    @Query("UPDATE notification_app_config SET warning_notifications_enabled = :enabled WHERE package_name = :packageName")
    suspend fun setWarningNotificationsEnabled(packageName: String, enabled: Boolean)

    /** Update block-before-open enabled state for a package. */
    @Query("UPDATE notification_app_config SET block_before_open_enabled = :enabled WHERE package_name = :packageName")
    suspend fun setBlockBeforeOpenEnabled(packageName: String, enabled: Boolean)

    /** Update last scan timestamp for a package. */
    @Query("UPDATE notification_app_config SET last_scan_timestamp = :timestamp WHERE package_name = :packageName")
    suspend fun updateLastScanTimestamp(packageName: String, timestamp: Long)

    /** Enable scanning for all non-system apps (also enables warning notifications and block-before-open). */
    @Query("UPDATE notification_app_config SET scanning_enabled = 1, warning_notifications_enabled = 1, block_before_open_enabled = 1 WHERE is_system_app = 0")
    suspend fun enableAllNonSystemApps()

    /** Disable scanning for all apps (also disables warning notifications and block-before-open). */
    @Query("UPDATE notification_app_config SET scanning_enabled = 0, warning_notifications_enabled = 0, block_before_open_enabled = 0")
    suspend fun disableAllApps()

    // ── Delete ──────────────────────────────────────────────────────────────────

    /** Delete config for a specific package. */
    @Query("DELETE FROM notification_app_config WHERE package_name = :packageName")
    suspend fun deleteConfig(packageName: String)

    /** Delete configs for packages that are no longer installed. */
    @Query("DELETE FROM notification_app_config WHERE package_name NOT IN (:installedPackages)")
    suspend fun deleteUninstalledApps(installedPackages: List<String>)

    /** Delete all configs. */
    @Query("DELETE FROM notification_app_config")
    suspend fun deleteAll()
}
