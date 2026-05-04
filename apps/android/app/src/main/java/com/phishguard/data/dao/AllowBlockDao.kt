/**
 * Room DAO for allowlist and blocklist operations.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.phishguard.data.entity.AllowBlockEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface AllowBlockDao {

    /** Insert a new allowlist or blocklist entry. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entry: AllowBlockEntity): Long

    /** Delete an allowlist or blocklist entry. */
    @Delete
    suspend fun delete(entry: AllowBlockEntity)

    /** Delete an entry by ID. */
    @Query("DELETE FROM allow_block_list WHERE id = :id")
    suspend fun deleteById(id: Long)

    /** Get all allowlist entries (is_blocked = false). */
    @Query("SELECT * FROM allow_block_list WHERE is_blocked = 0 ORDER BY added_at DESC")
    fun getAllAllowedFlow(): Flow<List<AllowBlockEntity>>

    /** Get all blocklist entries (is_blocked = true). */
    @Query("SELECT * FROM allow_block_list WHERE is_blocked = 1 ORDER BY added_at DESC")
    fun getAllBlockedFlow(): Flow<List<AllowBlockEntity>>

    /** Get a specific entry by domain. */
    @Query("SELECT * FROM allow_block_list WHERE domain = :domain LIMIT 1")
    suspend fun getByDomain(domain: String): AllowBlockEntity?

    /** Check if a domain is in the allowlist. */
    @Query("SELECT COUNT(*) FROM allow_block_list WHERE domain = :domain AND is_blocked = 0")
    suspend fun isAllowed(domain: String): Int

    /** Check if a domain is in the blocklist. */
    @Query("SELECT COUNT(*) FROM allow_block_list WHERE domain = :domain AND is_blocked = 1")
    suspend fun isBlocked(domain: String): Int

    /** Get the count of allowlist entries. */
    @Query("SELECT COUNT(*) FROM allow_block_list WHERE is_blocked = 0")
    suspend fun getAllowedCount(): Int

    /** Get the count of blocklist entries. */
    @Query("SELECT COUNT(*) FROM allow_block_list WHERE is_blocked = 1")
    suspend fun getBlockedCount(): Int

    /** Delete all allowlist entries. */
    @Query("DELETE FROM allow_block_list WHERE is_blocked = 0")
    suspend fun deleteAllAllowed()

    /** Delete all blocklist entries. */
    @Query("DELETE FROM allow_block_list WHERE is_blocked = 1")
    suspend fun deleteAllBlocked()

    /** Search allowlist entries by domain. */
    @Query("SELECT * FROM allow_block_list WHERE is_blocked = 0 AND domain LIKE '%' || :query || '%' ORDER BY added_at DESC")
    fun searchAllowedFlow(query: String): Flow<List<AllowBlockEntity>>

    /** Get all entries (both allow and block). */
    @Query("SELECT * FROM allow_block_list ORDER BY added_at DESC")
    suspend fun getAll(): List<AllowBlockEntity>

    /** Search blocklist entries by domain. */
    @Query("SELECT * FROM allow_block_list WHERE is_blocked = 1 AND domain LIKE '%' || :query || '%' ORDER BY added_at DESC")
    fun searchBlockedFlow(query: String): Flow<List<AllowBlockEntity>>
}
