/**
 * ViewModel factory for BlockedUrlOverlayViewModel.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 */
package com.phishguard.ui.blocked

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.phishguard.PhishGuardApp

/**
 * Factory for creating BlockedUrlOverlayViewModel with required dependencies.
 */
class BlockedUrlOverlayViewModelFactory(
    private val application: PhishGuardApp
) : ViewModelProvider.Factory {

    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(BlockedUrlOverlayViewModel::class.java)) {
            return BlockedUrlOverlayViewModel(
                application = application,
                database = application.database,
                scannerService = application.scannerService
            ) as T
        }
        throw IllegalArgumentException("Unknown ViewModel class: ${modelClass.name}")
    }
}
