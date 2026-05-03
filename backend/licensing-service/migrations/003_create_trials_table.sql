-- Migration 003: Create trials table for server-side trial enforcement
--
-- This table tracks 30-day free trials server-side, making the trial
-- tamper-resistant. Previously, trial state was stored purely in
-- chrome.storage.local (browser extension), which a savvy user could
-- clear or modify to reset the trial.
--
-- Privacy invariant:
--   - Only hashed device fingerprints are stored — never raw hardware IDs.
--   - No scanned URLs, browsing history, or user messages are stored.
--   - The device_fingerprint_hash is a SHA-256 hash of an opaque,
--     app-scoped UUID v4, not a raw hardware identifier.
--
-- See also: docs/licensing/DEVICE_FINGERPRINT_PRIVACY.md

CREATE TABLE IF NOT EXISTS trials (
    id                  SERIAL PRIMARY KEY,
    device_fingerprint_hash VARCHAR(64) NOT NULL,
    trial_start_date    TIMESTAMP NOT NULL DEFAULT NOW(),
    trial_end_date      TIMESTAMP NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trials_fingerprint ON trials(device_fingerprint_hash);
