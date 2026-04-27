-- Migration 001: Create licenses table
--
-- Defines the license data model for PhishGuard AI licensing service.
-- This table stores product license metadata only — no scanned URLs,
-- browsing history, or user messages ever reach this database.
--
-- Privacy invariant:
--   - device_fingerprint_hash stores a SHA-256 hash, never raw hardware IDs.
--   - All datetime values are naive UTC (SQLite-compatible).
--   - Payment_txn_id references a gateway transaction, not raw card data.
--
-- Applied by: init_db() during local dev / Alembic in production.

CREATE TABLE IF NOT EXISTS licenses (
    -- Primary key
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,

    -- Key & product
    license_key             VARCHAR(36) NOT NULL UNIQUE,   -- Cryptographically random UUID
    product_tier            VARCHAR(32) NOT NULL,           -- browser | android | desktop | ios

    -- Lifecycle
    status                  VARCHAR(16) NOT NULL DEFAULT 'active',  -- active | expired | revoked | regenerated
    device_fingerprint_hash VARCHAR(256),                   -- SHA-256 hashed device ID (NULL until activated)
    device_name             VARCHAR(256),                   -- Human-readable device label (NULLable)
    activation_date         DATETIME,                       -- Naive UTC: when first activated (NULLable)
    expiry_date             DATETIME,                       -- Naive UTC: 30 days from activation (NULLable)

    -- Regeneration
    regeneration_count      INTEGER NOT NULL DEFAULT 0,     -- How many times regenerated
    regeneration_limit      INTEGER NOT NULL DEFAULT 3,     -- Max regenerations per purchase

    -- Payment
    payment_txn_id          VARCHAR(128),                   -- Payment gateway transaction reference (NULLable)

    -- Timestamps (naive UTC)
    created_at              DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    updated_at              DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now'))
);

-- Indexes for common query patterns
CREATE UNIQUE INDEX IF NOT EXISTS uq_licenses_license_key ON licenses (license_key);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses (status);
CREATE INDEX IF NOT EXISTS idx_licenses_expiry_date ON licenses (expiry_date);
CREATE INDEX IF NOT EXISTS idx_licenses_device_fingerprint_hash ON licenses (device_fingerprint_hash);

-- Trigger to auto-update the updated_at timestamp on row modification
CREATE TRIGGER IF NOT EXISTS trg_licenses_updated_at
    AFTER UPDATE ON licenses
    FOR EACH ROW
BEGIN
    UPDATE licenses
    SET updated_at = strftime('%Y-%m-%dT%H:%M:%S', 'now')
    WHERE id = OLD.id;
END;
