/**
 * Room database for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 *
 * Defines the Room database with three tables:
 * - `scan_history` — stores scan result records
 * - `allow_block_list` — stores allowlist and blocklist entries
 * - `settings` — stores app configuration key-value pairs
 *
 * # Privacy
 *
 * - Raw notification content is NEVER stored in the database.
 * - Only the URL and scan result metadata are persisted.
 * - The database is local-only — no sync, no cloud backup.
 */
package com.phishguard.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.phishguard.data.dao.AllowBlockDao
import com.phishguard.data.dao.AppMonitoringDao
import com.phishguard.data.dao.NotificationAppDao
import com.phishguard.data.dao.ScanHistoryDao
import com.phishguard.data.dao.SettingsDao
import com.phishguard.data.dao.ThreatHistoryDao
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.AppMonitoringConfig
import com.phishguard.data.entity.NotificationAppConfig
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.data.entity.ThreatHistoryEntity

/**
 * PhishGuard Room database.
 *
 * Singleton pattern: use `AppDatabase.create(context)` to get the instance.
 * Database access should be done through the DAOs on background coroutines.
 */
@Database(
    entities = [
        ScanHistoryEntity::class,
        AllowBlockEntity::class,
        SettingsEntity::class,
        AppMonitoringConfig::class,
        NotificationAppConfig::class,
        ThreatHistoryEntity::class
    ],
    version = 4,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun scanHistoryDao(): ScanHistoryDao
    abstract fun allowBlockDao(): AllowBlockDao
    abstract fun settingsDao(): SettingsDao
    abstract fun appMonitoringDao(): AppMonitoringDao
    abstract fun notificationAppDao(): NotificationAppDao
    abstract fun threatHistoryDao(): ThreatHistoryDao

    companion object {
        private const val DATABASE_NAME = "phishguard.db"

        @Volatile
        private var INSTANCE: AppDatabase? = null

        /**
         * Get or create the database singleton.
         *
         * @param context Application context.
         * @return The singleton AppDatabase instance.
         */
        fun create(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: buildDatabase(context).also { INSTANCE = it }
            }
        }

        private fun buildDatabase(context: Context): AppDatabase {
            return Room.databaseBuilder(
                context.applicationContext,
                AppDatabase::class.java,
                DATABASE_NAME
            )
                .fallbackToDestructiveMigration()
                .build()
        }

        /** Close the database instance (for testing). */
        fun destroyInstance() {
            INSTANCE?.close()
            INSTANCE = null
        }
    }
}
