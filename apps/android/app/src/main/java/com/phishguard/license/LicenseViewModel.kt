/**
 * ViewModel for license management UI in PhishGuard Android.
 *
 * S6_75-T5, T6, T7, T8: Enforcement gate, activation screen, regeneration
 * flow, and license state badge.
 */
package com.phishguard.license

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the license section of the app.
 */
data class LicenseUiState(
    val isLoading: Boolean = true,
    val canScan: Boolean = false,
    val state: LicenseState = LicenseState.Unlicensed,
    val validationResult: LicenseValidationResult? = null,
    val activationResult: ActivationResult? = null,
    val regenerateResult: RegenerateResult? = null,
    val errorMessage: String? = null,
    val currentView: LicenseView = LicenseView.Scanner
)

enum class LicenseView { Scanner, Activation, Regeneration }

/**
 * ViewModel driving all license-related UI.
 *
 * T5: Trial enforcement gate (checkScanAllowed)
 * T6: Activation/purchase screen (activateLicense)
 * T7: Regeneration flow (regenerateLicense)
 * T8: License state badge (state exposed via uiState)
 */
class LicenseViewModel(application: Application) : AndroidViewModel(application) {

    private val client = LicenseClient(application)

    private val _uiState = MutableStateFlow(LicenseUiState())
    val uiState: StateFlow<LicenseUiState> = _uiState.asStateFlow()

    init {
        refreshLicenseState()
    }

    /** T5: Check if scanning is allowed and update UI state. */
    fun refreshLicenseState() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, errorMessage = null)
            try {
                val gateResult = client.checkScanAllowed()
                _uiState.value = LicenseUiState(
                    isLoading = false,
                    canScan = gateResult.canScan,
                    state = gateResult.state,
                    validationResult = gateResult.result,
                    currentView = LicenseView.Scanner
                )
            } catch (e: Exception) {
                _uiState.value = LicenseUiState(
                    isLoading = false,
                    canScan = false,
                    state = LicenseState.Invalid,
                    errorMessage = e.message ?: "Failed to check license"
                )
            }
        }
    }

    /** Switch to the activation view. */
    fun showActivationView() {
        _uiState.value = _uiState.value.copy(
            currentView = LicenseView.Activation,
            errorMessage = null
        )
    }

    /** Switch to the regeneration view. */
    fun showRegenerationView() {
        _uiState.value = _uiState.value.copy(
            currentView = LicenseView.Regeneration,
            errorMessage = null
        )
    }

    /** Go back to the scanner view. */
    fun showScannerView() {
        _uiState.value = _uiState.value.copy(
            currentView = LicenseView.Scanner,
            errorMessage = null
        )
    }

    /** T6: Activate a license key. */
    fun activateLicense(licenseKey: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, errorMessage = null)
            try {
                val result = client.activateLicense(licenseKey)
                if (result.success) {
                    _uiState.value = LicenseUiState(
                        isLoading = false,
                        canScan = result.state.canScan(),
                        state = result.state,
                        validationResult = LicenseValidationResult(
                            state = result.state,
                            daysRemaining = result.daysRemaining,
                            productTier = result.productTier,
                            message = result.message
                        ),
                        activationResult = result,
                        currentView = LicenseView.Scanner
                    )
                } else {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        errorMessage = result.message
                    )
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = e.message ?: "Activation failed"
                )
            }
        }
    }

    /** T7: Regenerate a lost license key. */
    fun regenerateLicense(email: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, errorMessage = null)
            try {
                val result = client.regenerateLicense(email = email)
                if (result.success) {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        regenerateResult = result,
                        currentView = LicenseView.Scanner
                    )
                    // Refresh state to show the new license
                    refreshLicenseState()
                } else {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        errorMessage = result.message
                    )
                }
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = e.message ?: "Regeneration failed"
                )
            }
        }
    }

    /** Remove stored license key and go back to unlicensed state. */
    fun removeLicense() {
        viewModelScope.launch {
            client.removeStoredLicenseKey()
            client.clearCache()
            refreshLicenseState()
        }
    }
}
