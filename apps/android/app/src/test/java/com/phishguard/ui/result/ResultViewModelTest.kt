/**
 * Unit tests for ResultViewModel.
 *
 * AGENT_ANDROID — Sprint 13: Result/warning screen (S13-T2)
 *
 * Tests the override state machine:
 * - Medium-risk flow: single click to continue
 * - High/critical flow: checkbox + 5-second cooldown before override
 * - Override token generation, validation, and 30-second expiry
 * - Allow/Block domain actions
 * - Error handling
 */
package com.phishguard.ui.result

import com.phishguard.data.AppDatabase
import com.phishguard.data.dao.AllowBlockDao
import com.phishguard.data.dao.ScanHistoryDao
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScannerService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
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
 * Tests for ResultViewModel override state machine.
 *
 * S13-T2: Unit tests for override token generation, validation, and expiry.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ResultViewModelTest {

    private lateinit var database: AppDatabase
    private lateinit var scannerService: ScannerService
    private lateinit var scanHistoryDao: ScanHistoryDao
    private lateinit var allowBlockDao: AllowBlockDao
    private lateinit var viewModel: ResultViewModel

    private val testDispatcher = StandardTestDispatcher()
    private val testScope = TestScope(testDispatcher)

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)

        // Mock dependencies
        database = mock(AppDatabase::class.java)
        scannerService = mock(ScannerService::class.java)
        scanHistoryDao = mock(ScanHistoryDao::class.java)
        allowBlockDao = mock(AllowBlockDao::class.java)

        `when`(database.scanHistoryDao()).thenReturn(scanHistoryDao)
        `when`(database.allowBlockDao()).thenReturn(allowBlockDao)
    }

    // ── Initial state tests ──────────────────────────────────────────────────

    @Test
    fun `initial state has loading true and no result`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        val state = viewModel.uiState.value
        assertFalse(state.isLoading) // null scanId immediately sets error
        assertNotNull(state.errorMessage)
        assertNull(state.scanResult)
    }

    @Test
    fun `loadScanResult with null scanId shows error`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        val state = viewModel.uiState.value
        assertEquals("No scan result ID provided", state.errorMessage)
    }

    @Test
    fun `loadScanResult with non-existent scanId shows error`() = testScope.runTest {
        `when`(scanHistoryDao.getById(999L)).thenReturn(null)

        viewModel = ResultViewModel(database, scannerService, scanId = 999L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals("Scan result not found", state.errorMessage)
    }

    // ── Medium risk override flow tests ──────────────────────────────────────

    @Test
    fun `medium risk override is available immediately`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Medium")
        val result = createScanResult(riskLevel = "Medium")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state.overrideAvailable)
        assertEquals(0, state.cooldownRemaining)
    }

    @Test
    fun `medium risk continue anyway proceeds immediately`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Medium")
        val result = createScanResult(riskLevel = "Medium")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onContinueAnyway()
        val state = viewModel.uiState.value
        assertTrue(state.hasContinued)
    }

    // ── High/Critical risk override flow tests ───────────────────────────────

    @Test
    fun `high risk starts cooldown and override not available initially`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.overrideAvailable)
        assertTrue(state.cooldownRemaining > 0)
    }

    @Test
    fun `critical risk requires checkbox and cooldown for override`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Critical")
        val result = createScanResult(riskLevel = "Critical")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Initially override not available
        assertFalse(viewModel.uiState.value.overrideAvailable)

        // Check the risk acknowledgment
        viewModel.onRiskAcknowledgedChanged(true)

        // Advance past the 5-second cooldown
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state.overrideAvailable)
        assertFalse(state.tokenExpired)
        assertNotNull(state.overrideToken)
    }

    @Test
    fun `critical risk continue anyway requires checkbox and cooldown`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Critical")
        val result = createScanResult(riskLevel = "Critical")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Try to continue without checkbox — should not work
        viewModel.onContinueAnyway()
        assertFalse(viewModel.uiState.value.hasContinued)

        // Check checkbox and advance cooldown
        viewModel.onRiskAcknowledgedChanged(true)
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Now continue should work
        viewModel.onContinueAnyway()
        assertTrue(viewModel.uiState.value.hasContinued)
    }

    @Test
    fun `critical risk continue anyway fails without checkbox`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Critical")
        val result = createScanResult(riskLevel = "Critical")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Advance cooldown without checking checkbox
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Override should not be available since checkbox wasn't checked
        viewModel.onContinueAnyway()
        assertFalse(viewModel.uiState.value.hasContinued)
    }

    // ── Override token tests ─────────────────────────────────────────────────

    @Test
    fun `override token is generated after cooldown and checkbox`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onRiskAcknowledgedChanged(true)
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        val token = viewModel.uiState.value.overrideToken
        assertNotNull(token)
        assertTrue(token!!.isNotBlank())
    }

    @Test
    fun `validateOverrideToken returns true for valid token`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onRiskAcknowledgedChanged(true)
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        val token = viewModel.uiState.value.overrideToken
        assertTrue(viewModel.validateOverrideToken(token!!))
    }

    @Test
    fun `validateOverrideToken returns false for invalid token`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        assertFalse(viewModel.validateOverrideToken("invalid-token"))
    }

    @Test
    fun `override token expires after 30 seconds`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onRiskAcknowledgedChanged(true)
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        assertTrue(viewModel.uiState.value.overrideAvailable)

        // Advance past 30-second token expiry
        advanceTimeBy(31000L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state.tokenExpired)
        assertFalse(state.overrideAvailable)
        assertNull(state.overrideToken)
    }

    @Test
    fun `continue anyway fails after token expiry`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onRiskAcknowledgedChanged(true)
        advanceTimeBy(6000L)
        testDispatcher.scheduler.advanceUntilIdle()

        // Advance past 30-second token expiry
        advanceTimeBy(31000L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onContinueAnyway()
        assertFalse(viewModel.uiState.value.hasContinued)
    }

    // ── Safe/Low risk tests ──────────────────────────────────────────────────

    @Test
    fun `safe risk does not show override flow`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Safe")
        val result = createScanResult(riskLevel = "Safe")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.overrideAvailable)
        assertEquals(5, state.cooldownRemaining) // Default value, not started
    }

    // ── Allow/Block domain tests ─────────────────────────────────────────────

    @Test
    fun `onAllowDomain adds domain to allowlist`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Medium")
        val result = createScanResult(riskLevel = "Medium")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onAllowDomain()
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).insert(any<AllowBlockEntity>())
    }

    @Test
    fun `onBlockDomain adds domain to blocklist`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "High")
        val result = createScanResult(riskLevel = "High")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(result)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onBlockDomain()
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).insert(any<AllowBlockEntity>())
    }

    @Test
    fun `onAllowDomain does nothing when no scan result`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        viewModel.onAllowDomain()
        // Should not crash
    }

    @Test
    fun `onBlockDomain does nothing when no scan result`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        viewModel.onBlockDomain()
        // Should not crash
    }

    // ── Error handling tests ─────────────────────────────────────────────────

    @Test
    fun `loadScanResult with parse failure shows error`() = testScope.runTest {
        val entity = createHistoryEntity(riskLevel = "Safe")

        `when`(scanHistoryDao.getById(1L)).thenReturn(entity)
        `when`(scannerService.parseResultFromJson(any(), any(), any(), any())).thenReturn(null)

        viewModel = ResultViewModel(database, scannerService, scanId = 1L)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals("Failed to parse scan result", state.errorMessage)
    }

    @Test
    fun `onDismissActionError clears error`() {
        viewModel = ResultViewModel(database, scannerService, scanId = null)
        viewModel.onDismissActionError()
        assertNull(viewModel.uiState.value.actionError)
    }

    // ── Helper methods ───────────────────────────────────────────────────────

    private fun createHistoryEntity(
        riskLevel: String,
        id: Long = 1L
    ): ScanHistoryEntity {
        return ScanHistoryEntity(
            id = id,
            url = "https://example.com/page",
            domain = "example.com",
            riskLevel = riskLevel,
            riskScore = when (riskLevel) {
                "Critical" -> 0.95
                "High" -> 0.75
                "Medium" -> 0.5
                else -> 0.0
            },
            action = if (riskLevel == "Safe") "Allow" else "Block",
            ruleMatchCount = if (riskLevel == "Safe") 0 else 3,
            scanDurationMs = 150,
            scanContextLabel = "Manual Entry",
            resultJson = """{"decision":{"risk_level":"$riskLevel"}}""",
            timestamp = System.currentTimeMillis()
        )
    }

    private fun createScanResult(
        riskLevel: String,
        domain: String = "example.com"
    ): ScannerService.ScanResult {
        return ScannerService.ScanResult(
            riskLevel = riskLevel,
            riskScore = when (riskLevel) {
                "Critical" -> 0.95
                "High" -> 0.75
                "Medium" -> 0.5
                else -> 0.0
            },
            action = if (riskLevel == "Safe") "Allow" else "Block",
            domain = domain,
            normalizedUrl = "https://$domain/page",
            ruleMatchCount = if (riskLevel == "Safe") 0 else 3,
            scanDurationMs = 150,
            explanationSummary = "Test explanation for $riskLevel risk",
            matchedSignals = listOf("Signal 1", "Signal 2"),
            rawJson = """{"decision":{"risk_level":"$riskLevel"}}"""
        )
    }
}
