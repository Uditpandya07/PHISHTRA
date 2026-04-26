-- Placeholder migration: licenses table
-- This will be expanded in Sprint 6.5

CREATE TABLE IF NOT EXISTS licenses (
    id              SERIAL PRIMARY KEY,
    license_key     UUID NOT NULL UNIQUE,
    product_tier    VARCHAR(32) NOT NULL,
    status          VARCHAR(16) NOT NULL DEFAULT 'active',
    device_fingerprint VARCHAR(256),
    device_name     VARCHAR(256),
    activation_date TIMESTAMP WITH TIME ZONE,
    expiry_date     TIMESTAMP WITH TIME ZONE,
    regeneration_count INTEGER DEFAULT 0,
    regeneration_limit INTEGER DEFAULT 3,
    payment_txn_id  VARCHAR(128),
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_licenses_license_key ON licenses (license_key);
CREATE INDEX idx_licenses_status ON licenses (status);
