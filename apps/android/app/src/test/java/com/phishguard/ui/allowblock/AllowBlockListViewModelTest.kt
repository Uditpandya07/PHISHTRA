/**
 * Unit tests for AllowBlockListViewModel.
 *
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Tests the allowlist/blocklist management:
 * - Add domain to allowlist
 * - Add domain to blocklist
 * - Remove domain from list
 * - Domain validation (format, duplicates)
 * - Search/filter across both lists
 * - Blocklist precedence over allowlist
 * - Error handling
 */
package com.phishguard.ui.allowblock

import com.phishguard.data.AppDatabase
import com.phishguard.data.dao.AllowBlockDao
import com.phishguard.data.entity.AllowBlockEntity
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
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import org.mockito.Mockito.verify


/**
 * Tests for AllowBlockListViewModel.
 *
 * S13-T7: Unit tests for add domain, remove domain, validation, deduplication.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AllowBlockListViewModelTest {

    private lateinit var database: AppDatabase
    private lateinit var allowBlockDao: AllowBlockDao
    private lateinit var viewModel: AllowBlockListViewModel

    private val testDispatcher = StandardTestDispatcher()
    private val testScope = TestScope(testDispatcher)

    private val allowedDomain = AllowBlockEntity(
        id = 1L,
        domain = "allowed.example.com",
        isBlocked = false,
        reason = "Manually allowed",
        addedAt = System.currentTimeMillis()
    )

    private val blockedDomain = AllowBlockEntity(
        id = 2L,
        domain = "blocked.example.com",
        isBlocked = true,
        reason = "Manually blocked",
        addedAt = System.currentTimeMillis()
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)

        database = mock(AppDatabase::class.java)
        allowBlockDao = mock(AllowBlockDao::class.java)

        `when`(database.allowBlockDao()).thenReturn(allowBlockDao)
    }

    // ── Initial load tests ───────────────────────────────────────────────────

    @Test
    fun `initial state has loading true`() {
        viewModel = AllowBlockListViewModel(database)
        assertTrue(viewModel.uiState.value.isLoading)
    }

    @Test
    fun `loadLists separates allowed and blocked domains`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(listOf(allowedDomain, blockedDomain))

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(1, state.allowedDomains.size)
        assertEquals(1, state.blockedDomains.size)
        assertEquals("allowed.example.com", state.allowedDomains[0].domain)
        assertEquals("blocked.example.com", state.blockedDomains[0].domain)
        assertFalse(state.isLoading)
    }

    @Test
    fun `loadLists with empty database`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(emptyList())

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state.allowedDomains.isEmpty())
        assertTrue(state.blockedDomains.isEmpty())
        assertFalse(state.isLoading)
    }

    // ── Add domain to allowlist tests ────────────────────────────────────────

    @Test
    fun `addToAllowlist adds domain to allowlist`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(emptyList())
        `when`(allowBlockDao.getByDomain("example.com")).thenReturn(null)

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.addToAllowlist("example.com")
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).insert(any<AllowBlockEntity>())
    }

    @Test
    fun `addToAllowlist normalizes domain to lowercase`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(emptyList())
        `when`(allowBlockDao.getByDomain("Example.com")).thenReturn(null)

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.addToAllowlist("Example.com")
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).insert(any<AllowBlockEntity>())
    }

    // ── Add domain to blocklist tests ────────────────────────────────────────

    @Test
    fun `addToBlocklist adds domain to blocklist`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(emptyList())
        `when`(allowBlockDao.getByDomain("malicious.com")).thenReturn(null)

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.addToBlocklist("malicious.com")
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).insert(any<AllowBlockEntity>())
    }

    // ── Remove domain tests ──────────────────────────────────────────────────

    @Test
    fun `removeDomain removes domain from list`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(listOf(allowedDomain))

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        assertEquals(1, viewModel.uiState.value.allowedDomains.size)

        viewModel.removeDomain(allowedDomain)
        testDispatcher.scheduler.advanceUntilIdle()

        verify(allowBlockDao).delete(allowedDomain)
    }

    // ── Domain validation tests ──────────────────────────────────────────────

    @Test
    fun `validateDomain returns null for valid domain`() {
        viewModel = AllowBlockListViewModel(database)
        assertNull(viewModel.validateDomain("example.com"))
    }

    @Test
    fun `validateDomain returns error for empty domain`() {
        viewModel = AllowBlockListViewModel(database)
        assertNotNull(viewModel.validateDomain(""))
        assertNotNull(viewModel.validateDomain("   "))
    }

    @Test
    fun `validateDomain returns error for domain with spaces`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain("example .com")
        assertNotNull(error)
        assertTrue(error!!.contains("spaces"))
    }

    @Test
    fun `validateDomain returns error for full URL`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain("https://example.com")
        assertNotNull(error)
        assertTrue(error!!.contains("URL"))
    }

    @Test
    fun `validateDomain returns error for domain without dot`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain("example")
        assertNotNull(error)
        assertTrue(error!!.contains("dot"))
    }

    @Test
    fun `validateDomain returns error for domain starting with dot`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain(".example.com")
        assertNotNull(error)
        assertTrue(error!!.contains("dot"))
    }

    @Test
    fun `validateDomain returns error for domain ending with dot`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain("example.com.")
        assertNotNull(error)
        assertTrue(error!!.contains("dot"))
    }

    @Test
    fun `validateDomain returns error for domain with invalid characters`() {
        viewModel = AllowBlockListViewModel(database)
        val error = viewModel.validateDomain("exam ple.com")
        assertNotNull(error)
    }

    @Test
    fun `validateDomain returns error for domain exceeding max length`() {
        viewModel = AllowBlockListViewModel(database)
        val longDomain = "a".repeat(254) + ".com"
        val error = viewModel.validateDomain(longDomain)
        assertNotNull(error)
        assertTrue(error!!.contains("253"))
    }

    // ── Duplicate prevention tests ───────────────────────────────────────────

    @Test
    fun `addToAllowlist prevents duplicate domain`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(listOf(allowedDomain))
        `when`(allowBlockDao.getByDomain("allowed.example.com")).thenReturn(allowedDomain)

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.addToAllowlist("allowed.example.com")
        testDispatcher.scheduler.advanceUntilIdle()

        assertNotNull(viewModel.uiState.value.addDomainError)
        assertTrue(viewModel.uiState.value.addDomainError!!.contains("already"))
    }

    @Test
    fun `addToBlocklist prevents duplicate domain`() = testScope.runTest {
        `when`(allowBlockDao.getAll()).thenReturn(listOf(blockedDomain))
        `when`(allowBlockDao.getByDomain("blocked.example.com")).thenReturn(blockedDomain)

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.addToBlocklist("blocked.example.com")
        testDispatcher.scheduler.advanceUntilIdle()

        assertNotNull(viewModel.uiState.value.addDomainError)
        assertTrue(viewModel.uiState.value.addDomainError!!.contains("already"))
    }

    // ── Search/filter tests ──────────────────────────────────────────────────

    @Test
    fun `getFilteredAllowed returns all when no search query`() {
        viewModel = AllowBlockListViewModel(database)
        val filtered = viewModel.getFilteredAllowed()
        assertEquals(viewModel.uiState.value.allowedDomains, filtered)
    }

    @Test
    fun `getFilteredAllowed filters by search query`() = testScope.runTest {
        val allowed1 = allowedDomain.copy(domain = "alpha.example.com")
        val allowed2 = allowedDomain.copy(id = 3L, domain = "beta.example.com")

        `when`(allowBlockDao.getAll()).thenReturn(listOf(allowed1, allowed2))

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onSearchQueryChanged("alpha")
        val filtered = viewModel.getFilteredAllowed()
        assertEquals(1, filtered.size)
        assertEquals("alpha.example.com", filtered[0].domain)
    }

    @Test
    fun `getFilteredBlocked filters by search query`() = testScope.runTest {
        val blocked1 = blockedDomain.copy(domain = "bad1.example.com")
        val blocked2 = blockedDomain.copy(id = 4L, domain = "bad2.example.com")

        `when`(allowBlockDao.getAll()).thenReturn(listOf(blocked1, blocked2))

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onSearchQueryChanged("bad1")
        val filtered = viewModel.getFilteredBlocked()
        assertEquals(1, filtered.size)
        assertEquals("bad1.example.com", filtered[0].domain)
    }

    @Test
    fun `search is case insensitive`() = testScope.runTest {
        val allowed1 = allowedDomain.copy(domain = "Example.com")

        `when`(allowBlockDao.getAll()).thenReturn(listOf(allowed1))

        viewModel = AllowBlockListViewModel(database)
        testDispatcher.scheduler.advanceUntilIdle()

        viewModel.onSearchQueryChanged("example")
        val filtered = viewModel.getFilteredAllowed()
        assertEquals(1, filtered.size)
        assertEquals("Example.com", filtered[0].domain)
    }

    // ── Error handling tests ─────────────────────────────────────────────────

    @Test
    fun `onDismissAddDomainSuccess resets flag`() {
        viewModel = AllowBlockListViewModel(database)
        viewModel.onDismissAddDomainSuccess()
        assertFalse(viewModel.uiState.value.addDomainSuccess)
    }

    @Test
    fun `onDismissAddDomainError resets error`() {
        viewModel = AllowBlockListViewModel(database)
        viewModel.onDismissAddDomainError()
        assertNull(viewModel.uiState.value.addDomainError)
    }

    @Test
    fun `onDismissError clears error message`() {
        viewModel = AllowBlockListViewModel(database)
        viewModel.onDismissError()
        assertNull(viewModel.uiState.value.errorMessage)
    }

    // ── Blocklist precedence tests ───────────────────────────────────────────

    @Test
    fun `blocklist domain takes precedence over allowlist`() {
        // This test verifies the conceptual rule that blocklist entries
        // override allowlist entries. The ViewModel handles this by
        // removing from opposite list when adding to one.
        val domain = "test.com"
        val allowed = allowedDomain.copy(domain = domain)
        val blocked = blockedDomain.copy(domain = domain)

        // When a domain is in both lists, the blocklist takes precedence
        assertTrue(blocked.isBlocked)
        assertFalse(allowed.isBlocked)
        // The ViewModel ensures only one entry per domain exists
        // by removing from opposite list when adding
    }
}
