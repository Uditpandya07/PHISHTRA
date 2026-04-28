/**
 * Background service worker.
 *
 * S6_75-T5, T6, T7, T8: Handles license-related messages from popup and
 * settings pages, and enforces the 30-day trial/license gate before
 * allowing scanning.
 *
 * In Sprint 7+ this worker will also load the WASM core and orchestrate
 * scans. License enforcement is the first active code path.
 */

import {
  checkScanAllowed,
  activateLicense,
  regenerateLicense,
  validateLicense,
  LICENSE_MESSAGE_TYPES,
} from '../shared/license-client';
import { LicenseState } from '../shared/license-constants';

// ── Message Router ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (
    message: { type: string; [key: string]: unknown },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => {
    const { type, ...payload } = message;

    switch (type) {
      // ── T5: Check scan allowed ─────────────────────────────────
      case LICENSE_MESSAGE_TYPES.CHECK_LICENSE: {
        checkScanAllowed()
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              canScan: false,
              state: LicenseState.Invalid,
              result: {
                state: LicenseState.Invalid,
                days_remaining: 0,
                product_tier: null,
                message: err instanceof Error ? err.message : 'License check failed',
              },
            }),
          );
        return true; // Keep channel open for async response
      }

      // ── T6: Activate license ────────────────────────────────────
      case LICENSE_MESSAGE_TYPES.ACTIVATE_LICENSE: {
        const licenseKey = (payload as { license_key?: string }).license_key;
        if (!licenseKey || typeof licenseKey !== 'string') {
          sendResponse({
            success: false,
            license_key: '',
            product_tier: '',
            state: LicenseState.Invalid,
            days_remaining: 0,
            message: 'No license key provided.',
          });
          return false;
        }

        activateLicense(licenseKey)
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              success: false,
              license_key: licenseKey,
              product_tier: '',
              state: LicenseState.Invalid,
              days_remaining: 0,
              message: err instanceof Error ? err.message : 'Activation failed',
            }),
          );
        return true;
      }

      // ── T7: Regenerate license ─────────────────────────────────
      case LICENSE_MESSAGE_TYPES.REGENERATE_LICENSE: {
        const { email } = payload as { email?: string };

        regenerateLicense(email)
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              success: false,
              new_license_key: null,
              message: err instanceof Error ? err.message : 'Regeneration failed',
            }),
          );
        return true;
      }

      // ── T8: Get license state ──────────────────────────────────
      case LICENSE_MESSAGE_TYPES.GET_LICENSE_STATE: {
        validateLicense()
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              state: LicenseState.Invalid,
              days_remaining: 0,
              product_tier: null,
              message: err instanceof Error ? err.message : 'Failed to get license state',
            }),
          );
        return true;
      }

      default:
        return false;
    }
  },
);
