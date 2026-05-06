/**
 * Room DAO for unified threat history operations.
 *
 * AGENT_ANDROID — Sprint 18: Unified threat dashboard (S18-T2)
 *
 * Provides data access for the unified threat history table,
 * which aggregates threats from all proactive features.
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.phishguard.data.entity.ThreatHistoryEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ThreatHistoryDao {

    /** Insert a new threat history record. Returns the row ID. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entry: ThreatHistoryEntity): Long

    /** Update an existing threat history record. */
    @Update
    suspend fun update(entry: ThreatHistoryEntity)

    /** Delete a specific threat history record. */
    @Delete
    suspend fun delete(entry: ThreatHistoryEntity)

    /** Get a threat history record by ID. */
    @Query("SELECT * FROM threat_history WHERE id = :id")
    suspend fun getById(id: Long): ThreatHistoryEntity?

    /** Get all threat history records ordered by most recent first. */
    @Query("SELECT * FROM threat_history ORDER BY detected_at DESC")
    fun getAllFlow(): Flow<List<ThreatHistoryEntity>>

    /** Get paginated threat history records. */
    @Query("SELECT * FROM threat_history ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getPaginated(limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Get the total count of threat history records. */
    @Query("SELECT COUNT(*) FROM threat_history")
    suspend fun getCount(): Int

    /** Get count of threats by source. */
    @Query("SELECT COUNT(*) FROM threat_history WHERE source = :source")
    suspend fun getCountBySource(source: String): Int

    /** Get count of threats by risk level. */
    @Query("SELECT COUNT(*) FROM threat_history WHERE risk_level = :riskLevel")
    suspend fun getCountByRiskLevel(riskLevel: String): Int

    /** Get count of threats detected today (since midnight). */
    @Query("SELECT COUNT(*) FROM threat_history WHERE detected_at >= :sinceTimestamp")
    suspend fun getCountSince(sinceTimestamp: Long): Int

    /** Get threats filtered by source. */
    @Query("SELECT * FROM threat_history WHERE source = :source ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getBySource(source: String, limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Get threats filtered by risk level. */
    @Query("SELECT * FROM threat_history WHERE risk_level = :riskLevel ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getByRiskLevel(riskLevel: String, limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Get threats filtered by source app package. */
    @Query("SELECT * FROM threat_history WHERE source_app_package = :packageName ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getBySourceApp(packageName: String, limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Get threats within a date range. */
    @Query("SELECT * FROM threat_history WHERE detected_at >= :startTimestamp AND detected_at <= :endTimestamp ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getByDateRange(startTimestamp: Long, endTimestamp: Long, limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Search threats by domain (partial match). */
    @Query("SELECT * FROM threat_history WHERE domain LIKE '%' || :query || '%' ORDER BY detected_at DESC LIMIT :limit OFFSET :offset")
    suspend fun searchByDomain(query: String, limit: Int, offset: Int): List<ThreatHistoryEntity>

    /** Get distinct source apps that have threat records. */
    @Query("SELECT DISTINCT source_app_package, source_app_name FROM threat_history WHERE source_app_package IS NOT NULL ORDER BY source_app_name")
    suspend fun getDistinctSourceApps(): List<SourceAppInfo>

    /** Get threat counts by source for statistics. */
    @Query("SELECT source, COUNT(*) as count FROM threat_history GROUP BY source ORDER BY count DESC")
    suspend fun getThreatCountsBySource(): List<SourceCount>

    /** Get threat counts by risk level for statistics. */
    @Query("SELECT risk_level, COUNT(*) as count FROM threat_history GROUP BY risk_level ORDER BY count DESC")
    suspend fun getThreatCountsByRiskLevel(): List<RiskLevelCount>

    /** Get threat counts by day for the last N days. */
    @Query("SELECT (detected_at / 86400000) as day, COUNT(*) as count FROM threat_history WHERE detected_at >= :sinceTimestamp GROUP BY day ORDER BY day ASC")
    suspend fun getThreatCountsByDay(sinceTimestamp: Long): List<DayCount>

    /** Delete all threat history records. */
    @Query("DELETE FROM threat_history")
    suspend fun deleteAll()

    /** Delete threat history records older than the given timestamp. */
    @Query("DELETE FROM threat_history WHERE detected_at < :beforeTimestamp")
    suspend fun deleteOlderThan(beforeTimestamp: Long): Int

    /** Mark a threat history record as viewed. */
    @Query("UPDATE threat_history SET is_viewed = 1 WHERE id = :id")
    suspend fun markAsViewed(id: Long)

    /** Mark a threat history record as allowed. */
    @Query("UPDATE threat_history SET is_allowed = 1 WHERE id = :id")
    suspend fun markAsAllowed(id: Long)

    /** Mark a threat history record as blocked. */
    @Query("UPDATE threat_history SET is_blocked = 1 WHERE id = :id")
    suspend fun markAsBlocked(id: Long)

    /** Data class for source app info. */
    data class SourceAppInfo(
        val source_app_package: String,
        val source_app_name: String?
    )

    /** Data class for source count. */
    data class SourceCount(
        val source: String,
        val count: Int
    )

    /** Data class for risk level count. */
    data class RiskLevelCount(
        val risk_level: String,
        val count: Int
    )

    /** Data class for day count. */
    data class DayCount(
        val day: Long,
        val count: Int
    )
}
