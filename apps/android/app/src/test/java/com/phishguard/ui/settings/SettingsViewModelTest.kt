/**
 * Unit tests for SettingsViewModel.
 *
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 *
 * Tests settings persistence and state management:
 * - Toggle switches: Scanner Enabled, History Enabled, Notification Scanner, QR Scanner Default
 * - Dropdown: History Retention Days (1-90)
 * - Dropdown: Max History Entries (10-1000)
 * - "Clear All History" button with confirmation dialog
 * - Settings persistence across restarts
 */
package com.phishguard.ui.settings

import com.phishguard.data.AppDatabase
import com.phishguard.data.dao.ScanHistoryDao
import com.phishguard.data.dao.SettingsDao
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import org.mockito.kotlin.any
import org.mockito.kotlin.verify

/**
 * Tests for SettingsViewModel.
 *
 * S13-T6: Unit tests for toggle persistence, clear history, retention behavior.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SettingsViewModelTest {

    private lateinit var database: AppDatabase
    private lateinit var settingsDao: SettingsDao
    private lateinit var scanHistoryDao: ScanHistoryDao
    private lateinit var viewModel: SettingsViewModel

    private val testDispatcher = StandardTestDispatcher()
    private val testScope = TestScope(testDispatcher)

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)

        database = mock(AppDatabase::class.java)
        settingsDao = mock(SettingsDao::class.java)
        scanHistoryDao = mock(ScanHistoryDao::class.java)

        `when`(database.settingsDao()).thenReturn(settingsDao)
        `when`(database.scanHistoryDao()).thenReturn(scanHistoryDao)

        // Mock default settings
        `when`(settingsDao.getBoolean(SettingsEntity.KEY_SCANNER_ENABLED, true)).thenReturn(true)
        `when`(settingsDao.getBoolean(SettingsEntity.KEY_HISTORY_ENABLED, true)).thenReturn(true)
        `when`(settingsDao.getBoolean(SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED, false)).thenReturn(false)
        `when`(settingsDao.getBoolean(SettingsEntity.KEY_QR_SCANNER_DEFAULT, false)).thenReturn(false)
        `when`(settingsDao.getInt(SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 30)).thenReturn(30)
        `when`(settingsDao.getInt(SettingsEntity.KEY_MAX_HISTORY_ENTRIES, 500)).thenReturn(500)

        viewModel = SettingsViewModel(database)
    }

    // ── Initial state tests ──────────────────────────────────────────────────

    @Test
    fun `initial state has default settings`() {
        val state = viewModel.uiState.value
        assertTrue(state.scannerEnabled)
        assertTrue(state.historyEnabled)
        assertFalse(state.notificationScannerEnabled)
        assertFalse(state.qrScannerDefault)
        assertEquals(30, state.historyRetentionDays)
        assertEquals(500, state.maxHistoryEntries)
        assertFalse(state.isClearingHistory)
        assertFalse(state.clearHistoryDone)
        assertNull(state.errorMessage)
    }

    // ── Scanner toggle tests ─────────────────────────────────────────────────

    @Test
    fun `onScannerEnabledChanged updates state and persists`() = testScope.runTest {
        viewModel.onScannerEnabledChanged(false)
        assertEquals(false, viewModel.uiState.value.scannerEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_SCANNER_ENABLED, false)
    }

    @Test
    fun `onScannerEnabledChanged toggles back to enabled`() = testScope.runTest {
        viewModel.onScannerEnabledChanged(false)
        viewModel.onScannerEnabledChanged(true)
        assertEquals(true, viewModel.uiState.value.scannerEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_SCANNER_ENABLED, true)
    }

    // ── History toggle tests ─────────────────────────────────────────────────

    @Test
    fun `onHistoryEnabledChanged updates state and persists`() = testScope.runTest {
        viewModel.onHistoryEnabledChanged(false)
        assertEquals(false, viewModel.uiState.value.historyEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_HISTORY_ENABLED, false)
    }

    @Test
    fun `onHistoryEnabledChanged toggles back to enabled`() = testScope.runTest {
        viewModel.onHistoryEnabledChanged(false)
        viewModel.onHistoryEnabledChanged(true)
        assertEquals(true, viewModel.uiState.value.historyEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_HISTORY_ENABLED, true)
    }

    // ── Notification scanner toggle tests ────────────────────────────────────

    @Test
    fun `onNotificationScannerEnabledChanged updates state and persists`() = testScope.runTest {
        viewModel.onNotificationScannerEnabledChanged(true)
        assertEquals(true, viewModel.uiState.value.notificationScannerEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED, true)
    }

    @Test
    fun `onNotificationScannerEnabledChanged toggles off`() = testScope.runTest {
        viewModel.onNotificationScannerEnabledChanged(true)
        viewModel.onNotificationScannerEnabledChanged(false)
        assertEquals(false, viewModel.uiState.value.notificationScannerEnabled)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED, false)
    }

    // ── QR scanner default toggle tests ──────────────────────────────────────

    @Test
    fun `onQrScannerDefaultChanged updates state and persists`() = testScope.runTest {
        viewModel.onQrScannerDefaultChanged(true)
        assertEquals(true, viewModel.uiState.value.qrScannerDefault)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_QR_SCANNER_DEFAULT, true)
    }

    @Test
    fun `onQrScannerDefaultChanged toggles off`() = testScope.runTest {
        viewModel.onQrScannerDefaultChanged(true)
        viewModel.onQrScannerDefaultChanged(false)
        assertEquals(false, viewModel.uiState.value.qrScannerDefault)
        verify(settingsDao).setBoolean(SettingsEntity.KEY_QR_SCANNER_DEFAULT, false)
    }

    // ── History retention days tests ─────────────────────────────────────────

    @Test
    fun `onHistoryRetentionDaysChanged updates state and persists`() = testScope.runTest {
        viewModel.onHistoryRetentionDaysChanged(7)
        assertEquals(7, viewModel.uiState.value.historyRetentionDays)
        verify(settingsDao).setInt(SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 7)
    }

    @Test
    fun `onHistoryRetentionDaysChanged clamps to minimum 1`() = testScope.runTest {
        viewModel.onHistoryRetentionDaysChanged(0)
        assertEquals(1, viewModel.uiState.value.historyRetentionDays)
        verify(settingsDao).setInt(SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 1)
    }

    @Test
    fun `onHistoryRetentionDaysChanged clamps to maximum 90`() = testScope.runTest {
        viewModel.onHistoryRetentionDaysChanged(100)
        assertEquals(90, viewModel.uiState.value.historyRetentionDays)
        verify(settingsDao).setInt(SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 90)
    }

    @Test
    fun `onHistoryRetentionDaysChanged with valid value in range`() = testScope.runTest {
        viewModel.onHistoryRetentionDaysChanged(45)
        assertEquals(45, viewModel.uiState.value.historyRetentionDays)
        verify(settingsDao).setInt(SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 45)
    }

    // ── Max history entries tests ────────────────────────────────────────────

    @Test
    fun `onMaxHistoryEntriesChanged updates state and persists`() = testScope.runTest {
        viewModel.onMaxHistoryEntriesChanged(100)
        assertEquals(100, viewModel.uiState.value.maxHistoryEntries)
        verify(settingsDao).setInt(SettingsEntity.KEY_MAX_HISTORY_ENTRIES, 100)
    }

    @Test
    fun `onMaxHistoryEntriesChanged clamps to minimum 10`() = testScope.runTest {
        viewModel.onMaxHistoryEntriesChanged(5)
        assertEquals(10, viewModel.uiState.value.maxHistoryEntries)
        verify(settingsDao).setInt(SettingsEntity.KEY_MAX_HISTORY_ENTRIES, 10)
    }

    @Test
    fun `onMaxHistoryEntriesChanged clamps to maximum 1000`() = testScope.runTest {
        viewModel.onMaxHistoryEntriesChanged(2000)
        assertEquals(1000, viewModel.uiState.value.maxHistoryEntries)
        verify(settingsDao).setInt(SettingsEntity.KEY_MAX_HISTORY_ENTRIES, 1000)
    }

    // ── Clear history tests ──────────────────────────────────────────────────

    @Test
    fun `onClearHistoryClicked clears all history`() = testScope.runTest {
        viewModel.onClearHistoryClicked()
        testDispatcher.scheduler.advanceUntilIdle()

        verify(scanHistoryDao).deleteAll()
        val state = viewModel.uiState.value
        assertFalse(state.isClearingHistory)
        assertTrue(state.clearHistoryDone)
    }

    @Test
    fun `onDismissClearHistoryDone resets flag`() {
        viewModel.onDismissClearHistoryDone()
        assertFalse(viewModel.uiState.value.clearHistoryDone)
    }

    // ── Error handling tests ─────────────────────────────────────────────────

    @Test
    fun `onDismissError clears error message`() {
        viewModel.onDismissError()
        assertNull(viewModel.uiState.value.errorMessage)
    }
}
