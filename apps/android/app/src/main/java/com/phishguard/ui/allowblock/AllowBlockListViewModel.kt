/**
 * ViewModel for the allowlist/blocklist management screen.
 *
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Manages the two-tab layout with add/remove/search functionality
 * for both allowed and blocked domains.
 */
package com.phishguard.ui.allowblock

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the allowlist/blocklist screen.
 */
data class AllowBlockUiState(
    val allowedDomains: List<AllowBlockEntity> = emptyList(),
    val blockedDomains: List<AllowBlockEntity> = emptyList(),
    val isLoading: Boolean = true,
    val searchQuery: String = "",
    val errorMessage: String? = null,
    val addDomainError: String? = null,
    val addDomainSuccess: Boolean = false
)

/**
 * ViewModel for the allowlist/blocklist management screen.
 */
class AllowBlockListViewModel(
    private val database: AppDatabase
) : ViewModel() {

    private val _uiState = MutableStateFlow(AllowBlockUiState())
    val uiState: StateFlow<AllowBlockUiState> = _uiState.asStateFlow()

    init {
        loadLists()
    }

    /**
     * Load both allowlist and blocklist from the database.
     */
    private fun loadLists() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            try {
                val allowBlockDao = database.allowBlockDao()
                val all = allowBlockDao.getAll()
                _uiState.value = _uiState.value.copy(
                    allowedDomains = all.filter { !it.isBlocked },
                    blockedDomains = all.filter { it.isBlocked },
                    isLoading = false
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = "Failed to load lists: ${e.message}"
                )
            }
        }
    }

    /**
     * Update the search query.
     */
    fun onSearchQueryChanged(query: String) {
        _uiState.value = _uiState.value.copy(searchQuery = query)
    }

    /**
     * Get filtered allowed domains based on search query.
     */
    fun getFilteredAllowed(): List<AllowBlockEntity> {
        val query = _uiState.value.searchQuery.lowercase()
        return if (query.isBlank()) {
            _uiState.value.allowedDomains
        } else {
            _uiState.value.allowedDomains.filter {
                it.domain.lowercase().contains(query)
            }
        }
    }

    /**
     * Get filtered blocked domains based on search query.
     */
    fun getFilteredBlocked(): List<AllowBlockEntity> {
        val query = _uiState.value.searchQuery.lowercase()
        return if (query.isBlank()) {
            _uiState.value.blockedDomains
        } else {
            _uiState.value.blockedDomains.filter {
                it.domain.lowercase().contains(query)
            }
        }
    }

    /**
     * Add a domain to the allowlist.
     */
    fun addToAllowlist(domain: String) {
        addDomain(domain, isBlocked = false)
    }

    /**
     * Add a domain to the blocklist.
     */
    fun addToBlocklist(domain: String) {
        addDomain(domain, isBlocked = true)
    }

    /**
     * Add a domain to either allowlist or blocklist.
     */
    private fun addDomain(domain: String, isBlocked: Boolean) {
        val validationError = validateDomain(domain)
        if (validationError != null) {
            _uiState.value = _uiState.value.copy(addDomainError = validationError)
            return
        }

        viewModelScope.launch {
            try {
                val allowBlockDao = database.allowBlockDao()
                val normalizedDomain = domain.trim().lowercase()

                // Check for duplicates
                val existing = allowBlockDao.getByDomain(normalizedDomain)
                if (existing != null) {
                    if (existing.isBlocked == isBlocked) {
                        _uiState.value = _uiState.value.copy(
                            addDomainError = "Domain is already in the ${if (isBlocked) "blocklist" else "allowlist"}"
                        )
                        return@launch
                    } else {
                        // Remove from opposite list first
                        allowBlockDao.delete(existing)
                    }
                }

                // Add to the list
                allowBlockDao.insert(
                    AllowBlockEntity(
                        domain = normalizedDomain,
                        isBlocked = isBlocked,
                        reason = if (isBlocked) "Manually blocked" else "Manually allowed"
                    )
                )

                // Reload lists
                loadLists()
                _uiState.value = _uiState.value.copy(
                    addDomainSuccess = true,
                    addDomainError = null
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    addDomainError = "Failed to add domain: ${e.message}"
                )
            }
        }
    }

    /**
     * Remove a domain from either list.
     */
    fun removeDomain(entity: AllowBlockEntity) {
        viewModelScope.launch {
            try {
                database.allowBlockDao().delete(entity)
                loadLists()
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    errorMessage = "Failed to remove domain: ${e.message}"
                )
            }
        }
    }

    /**
     * Validate a domain string.
     *
     * @return Error message if invalid, null if valid.
     */
    fun validateDomain(domain: String): String? {
        val trimmed = domain.trim()
        if (trimmed.isBlank()) return "Domain cannot be empty"
        if (trimmed.length > 253) return "Domain is too long (max 253 characters)"
        if (trimmed.contains(" ")) return "Domain cannot contain spaces"
        if (trimmed.contains("http://") || trimmed.contains("https://")) {
            return "Enter a domain name (e.g., example.com), not a full URL"
        }
        if (!trimmed.contains(".")) return "Domain must contain at least one dot (e.g., example.com)"
        if (trimmed.startsWith(".") || trimmed.endsWith(".")) {
            return "Domain cannot start or end with a dot"
        }
        // Basic domain character validation
        val validDomainRegex = Regex("^[a-zA-Z0-9.-]+$")
        if (!validDomainRegex.matches(trimmed)) {
            return "Domain contains invalid characters"
        }
        return null
    }

    /**
     * Dismiss the add domain success message.
     */
    fun onDismissAddDomainSuccess() {
        _uiState.value = _uiState.value.copy(addDomainSuccess = false)
    }

    /**
     * Dismiss the add domain error message.
     */
    fun onDismissAddDomainError() {
        _uiState.value = _uiState.value.copy(addDomainError = null)
    }

    /**
     * Dismiss the error message.
     */
    fun onDismissError() {
        _uiState.value = _uiState.value.copy(errorMessage = null)
    }

    /**
     * Factory for creating AllowBlockListViewModel with dependencies.
     */
    class Factory : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = PhishGuardApp.instance
            return AllowBlockListViewModel(app.database) as T
        }
    }
}
