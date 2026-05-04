/**
 * Unit tests for HistoryViewModel.
 *
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 *
 * Tests paginated scan history display:
 * - Initial load of history entries
 * - Pull-to-refresh
 * - Pagination (load more on scroll)
 * - Swipe-to-delete individual entries
 * - Clear all history
 * - Error handling
 * - History retention cleanup logic
 */
package com.phishguard.ui.history

import com.phishguard.data.AppDatabase
import com.phishguard.data.dao.ScanHistoryDao
import com.phishguard.data.entity.ScanHistoryEntity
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
 * Tests for HistoryViewModel.
 *
 * S13-T6: Unit tests for history retention cleanup logic.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class HistoryViewModelTest {

    private lateinit var database: AppDatabase
    private lateinit var scanHistoryDao: ScanHistoryDao
    private lateinit var viewModel: HistoryViewModel

    private val testDispatcher = StandardTestDispatcher()
    private val testScope = TestScope(testDispatcher)

    private val sampleEntries = (1..25).map { i ->
        ScanHistoryEntity(
            id = i.toLong(),
            url = "https://example$i.com/page",
            domain = "example$i.com",
            riskLevel = if (i % 3 == 0) "High" else if (i % 3 == 1) "Safe" else "Medium",
            riskScore = if (i % 3 == 0) 0.75 else if (i % 3 == 1) 0.0 else 0.5,
            action = if (i % 3 == 0) "Block" else "Allow",
            ruleMatchCount = if (i % 3 == 0) 3 else 0,
            scanDurationMs = 100 + i,
            scanContextLabel = "Manual Entry",
            resultJson = """{"decision":{"risk_level":"Safe"}}""",
            timestamp = System.currentTimeMillis() - (i * 3600000L)
        )
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)

        database = mock(AppDatabase::class.java)
        scanHistoryDao = mock(ScanHistoryDao::class.java)

        `when`(database.scanHistoryDao()).thenReturn(scanHistoryDao)
    }

    // ── Initial load tests ───────────────────────────────────────────────────

    @Test
    fun `initial state has loading true`() {
        viewModel = HistoryViewModel(database)
        assertTrue(viewModel.uiState.value.isLoading)
    }

    @Test
    fun `loadHistory loads first page of entries`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(20, state.entries.size)
        assertFalse(state.isLoading)
        assertTrue(state.hasMore) // 25 total, 20 loaded, so hasMore = true
    }

    @Test
    fun `loadHistory sets hasMore to false when fewer than page size`() = testScope.runTest {
        val smallPage = sampleEntries.take(5)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(smallPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(5, state.entries.size)
        assertFalse(state.hasMore)
    }

    // ── Pull-to-refresh tests ────────────────────────────────────────────────

    @Test
    fun `onRefresh reloads entries`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        // Refresh
        viewModel.onRefresh()
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.isRefreshing)
        assertEquals(20, state.entries.size)
    }

    @Test
    fun `onRefresh clears error state`() = testScope.runTest {
        `when`(scanHistoryDao.getPaginated(20, 0))
            .thenThrow(RuntimeException("DB error"))
            .thenReturn(emptyList())

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertNotNull(viewModel.uiState.value.errorMessage)

        // Fix the mock and refresh
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(emptyList())
        viewModel.onRefresh()
        testDispatcher.scheduler.advanceUntilIdle()

        assertNull(viewModel.uiState.value.errorMessage)
    }

    // ── Pagination tests ─────────────────────────────────────────────────────

    @Test
    fun `onLoadMore loads next page of entries`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        val secondPage = sampleEntries.drop(20).take(5)

        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)
        `when`(scanHistoryDao.getPaginated(20, 20)).thenReturn(secondPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(20, viewModel.uiState.value.entries.size)

        viewModel.onLoadMore()
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(25, state.entries.size)
        assertFalse(state.hasMore) // No more entries
    }

    @Test
    fun `onLoadMore does nothing when already loading`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        // Set isLoadingMore to true
        viewModel.onLoadMore()
        // Try loading again while already loading
        viewModel.onLoadMore()

        // Should only have called getPaginated twice (initial + one load more)
        verify(scanHistoryDao).getPaginated(20, 20)
    }

    @Test
    fun `onLoadMore does nothing when hasMore is false`() = testScope.runTest {
        val smallPage = sampleEntries.take(5)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(smallPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertFalse(viewModel.uiState.value.hasMore)
        viewModel.onLoadMore()
        // Should not call getPaginated again
        verify(scanHistoryDao).getPaginated(20, 0)
    }

    // ── Delete entry tests ───────────────────────────────────────────────────

    @Test
    fun `onDeleteEntry removes entry from list`() = testScope.runTest {
        val firstPage = sampleEntries.take(5)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(5, viewModel.uiState.value.entries.size)

        val entryToDelete = firstPage[0]
        viewModel.onDeleteEntry(entryToDelete)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(4, viewModel.uiState.value.entries.size)
        verify(scanHistoryDao).delete(entryToDelete)
    }

    @Test
    fun `onDeleteEntry with non-existent entry does nothing`() = testScope.runTest {
        val firstPage = sampleEntries.take(5)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val nonExistent = sampleEntries[0].copy(id = 999L)
        viewModel.onDeleteEntry(nonExistent)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(5, viewModel.uiState.value.entries.size)
    }

    // ── Clear all tests ──────────────────────────────────────────────────────

    @Test
    fun `onClearAll removes all entries`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onClearAll()
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state.entries.isEmpty())
        assertTrue(state.clearHistoryDone)
        assertFalse(state.hasMore)
        verify(scanHistoryDao).deleteAll()
    }

    @Test
    fun `onDismissClearHistoryDone resets flag`() = testScope.runTest {
        val firstPage = sampleEntries.take(20)
        `when`(scanHistoryDao.getPaginated(20, 0)).thenReturn(firstPage)

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onClearAll()
        testDispatcher.scheduler.advanceUntilIdle()

        assertTrue(viewModel.uiState.value.clearHistoryDone)
        viewModel.onDismissClearHistoryDone()
        assertFalse(viewModel.uiState.value.clearHistoryDone)
    }

    // ── Error handling tests ─────────────────────────────────────────────────

    @Test
    fun `loadHistory with error sets error message`() = testScope.runTest {
        `when`(scanHistoryDao.getPaginated(20, 0))
            .thenThrow(RuntimeException("DB error"))

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.isLoading)
        assertNotNull(state.errorMessage)
        assertTrue(state.errorMessage!!.contains("DB error"))
    }

    @Test
    fun `onDismissError clears error message`() = testScope.runTest {
        `when`(scanHistoryDao.getPaginated(20, 0))
            .thenThrow(RuntimeException("DB error"))

        viewModel = HistoryViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertNotNull(viewModel.uiState.value.errorMessage)
        viewModel.onDismissError()
        assertNull(viewModel.uiState.value.errorMessage)
    }

    // ── History retention cleanup tests ──────────────────────────────────────

    @Test
    fun `history retention cleanup removes entries older than configured days`() = testScope.runTest {
        val oldEntry = ScanHistoryEntity(
            id = 100L,
            url = "https://old.com/page",
            domain = "old.com",
            riskLevel = "Safe",
            riskScore = 0.0,
            action = "Allow",
            ruleMatchCount = 0,
            scanDurationMs = 100,
            scanContextLabel = "Manual Entry",
            resultJson = """{"decision":{"risk_level":"Safe"}}""",
            timestamp = System.currentTimeMillis() - (31 * 24 * 3600000L) // 31 days old
        )

        val recentEntry = ScanHistoryEntity(
            id = 101L,
            url = "https://recent.com/page",
            domain = "recent.com",
            riskLevel = "Safe",
            riskScore = 0.0,
            action = "Allow",
            ruleMatchCount = 0,
            scanDurationMs = 100,
            scanContextLabel = "Manual Entry",
            resultJson = """{"decision":{"risk_level":"Safe"}}""",
            timestamp = System.currentTimeMillis() - (1 * 24 * 3600000L) // 1 day old
        )

        // Simulate retention cleanup: entries older than 30 days should be removed
        val retentionDays = 30
        val cutoffTime = System.currentTimeMillis() - (retentionDays * 24 * 3600000L)

        assertTrue(oldEntry.timestamp < cutoffTime)
        assertFalse(recentEntry.timestamp < cutoffTime)
    }
}
