/**
 * Room DAO for settings operations.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 */
package com.phishguard.data.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

@Dao
interface SettingsDao {

    /** Observe a boolean setting value as a Flow. */
    fun observeBoolean(key: String, defaultValue: Boolean = true): Flow<Boolean> {
        return getSettingFlow(key).map { it?.value?.toBooleanStrictOrNull() ?: defaultValue }
    }


    /** Insert or replace a setting value. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setSetting(setting: SettingsEntity)

    /** Get a setting value by key. */
    @Query("SELECT * FROM settings WHERE `key` = :key LIMIT 1")
    suspend fun getSetting(key: String): SettingsEntity?

    /** Get a setting value by key as a Flow. */
    @Query("SELECT * FROM settings WHERE `key` = :key LIMIT 1")
    fun getSettingFlow(key: String): Flow<SettingsEntity?>

    /** Get all settings as a Flow. */
    @Query("SELECT * FROM settings")
    fun getAllFlow(): Flow<List<SettingsEntity>>

    /** Delete a setting by key. */
    @Query("DELETE FROM settings WHERE `key` = :key")
    suspend fun deleteSetting(key: String)

    /** Get a boolean setting value, defaulting to the given default. */
    suspend fun getBoolean(key: String, defaultValue: Boolean = true): Boolean {
        return getSetting(key)?.value?.toBooleanStrictOrNull() ?: defaultValue
    }

    /** Get an integer setting value, defaulting to the given default. */
    suspend fun getInt(key: String, defaultValue: Int = 0): Int {
        return getSetting(key)?.value?.toIntOrNull() ?: defaultValue
    }

    /** Get a long setting value, defaulting to the given default. */
    suspend fun getLong(key: String, defaultValue: Long = 0L): Long {
        return getSetting(key)?.value?.toLongOrNull() ?: defaultValue
    }

    /** Get a string setting value, defaulting to the given default. */
    suspend fun getString(key: String, defaultValue: String = ""): String {
        return getSetting(key)?.value ?: defaultValue
    }

    /** Set a boolean setting value. */
    suspend fun setBoolean(key: String, value: Boolean) {
        setSetting(SettingsEntity(key = key, value = value.toString()))
    }

    /** Set an integer setting value. */
    suspend fun setInt(key: String, value: Int) {
        setSetting(SettingsEntity(key = key, value = value.toString()))
    }

    /** Set a long setting value. */
    suspend fun setLong(key: String, value: Long) {
        setSetting(SettingsEntity(key = key, value = value.toString()))
    }

    /** Set a string setting value. */
    suspend fun putString(key: String, value: String) {
        setSetting(SettingsEntity(key = key, value = value))
    }
}
