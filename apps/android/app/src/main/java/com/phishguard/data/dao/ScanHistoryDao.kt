/**
 * Room DAO for scan history operations.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.phishguard.data.entity.ScanHistoryEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ScanHistoryDao {

    /** Insert a new scan history record. Returns the row ID. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entry: ScanHistoryEntity): Long

    /** Update an existing scan history record. */
    @Update
    suspend fun update(entry: ScanHistoryEntity)

    /** Delete a specific scan history record. */
    @Delete
    suspend fun delete(entry: ScanHistoryEntity)

    /** Get a scan history record by ID. */
    @Query("SELECT * FROM scan_history WHERE id = :id")
    suspend fun getById(id: Long): ScanHistoryEntity?

    /** Get a scan history record by ID as a Flow. */
    @Query("SELECT * FROM scan_history WHERE id = :id")
    fun getByIdFlow(id: Long): Flow<ScanHistoryEntity?>

    /** Get all scan history records ordered by most recent first. */
    @Query("SELECT * FROM scan_history ORDER BY scanned_at DESC")
    fun getAllFlow(): Flow<List<ScanHistoryEntity>>

    /** Get paginated scan history records. */
    @Query("SELECT * FROM scan_history ORDER BY scanned_at DESC LIMIT :limit OFFSET :offset")
    suspend fun getPaginated(limit: Int, offset: Int): List<ScanHistoryEntity>

    /** Get the total count of scan history records. */
    @Query("SELECT COUNT(*) FROM scan_history")
    suspend fun getCount(): Int

    /** Delete all scan history records. */
    @Query("DELETE FROM scan_history")
    suspend fun deleteAll()

    /** Delete scan history records older than the given timestamp. */
    @Query("DELETE FROM scan_history WHERE scanned_at < :beforeTimestamp")
    suspend fun deleteOlderThan(beforeTimestamp: Long): Int

    /**
     * Delete the oldest scan history records beyond the max count.
     * Keeps only the most recent [keepCount] records.
     */
    @Query("DELETE FROM scan_history WHERE id NOT IN (SELECT id FROM scan_history ORDER BY scanned_at DESC LIMIT :keepCount)")
    suspend fun deleteOldestExcess(keepCount: Int)

    /** Get scan history records for a specific domain. */
    @Query("SELECT * FROM scan_history WHERE domain = :domain ORDER BY scanned_at DESC")
    fun getByDomainFlow(domain: String): Flow<List<ScanHistoryEntity>>

    /** Get the most recent scan for a URL. */
    @Query("SELECT * FROM scan_history WHERE url = :url ORDER BY scanned_at DESC LIMIT 1")
    suspend fun getMostRecentByUrl(url: String): ScanHistoryEntity?

    /** Mark a scan history record as viewed. */
    @Query("UPDATE scan_history SET is_viewed = 1 WHERE id = :id")
    suspend fun markAsViewed(id: Long)

    /** Mark a scan history record as allowed. */
    @Query("UPDATE scan_history SET is_allowed = 1 WHERE id = :id")
    suspend fun markAsAllowed(id: Long)

    /** Mark a scan history record as blocked. */
    @Query("UPDATE scan_history SET is_blocked = 1 WHERE id = :id")
    suspend fun markAsBlocked(id: Long)

    /** Get count of scans for a context since a timestamp. */
    @Query("SELECT COUNT(*) FROM scan_history WHERE scan_context = :context AND scanned_at >= :sinceTimestamp")
    suspend fun getCountSince(context: Int, sinceTimestamp: Long): Int

    /** Get count of threat scans for a context since a timestamp. */
    @Query("SELECT COUNT(*) FROM scan_history WHERE scan_context = :context AND risk_level != 'Safe' AND risk_level != 'Allowed' AND scanned_at >= :sinceTimestamp")
    suspend fun getThreatCountSince(context: Int, sinceTimestamp: Long): Int
}
