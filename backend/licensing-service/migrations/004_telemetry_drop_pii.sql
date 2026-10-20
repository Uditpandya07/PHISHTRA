-- Migration 004: Drop PII fields from telemetry_events
-- Enforces Invariant 1 (Zero-Telemetry Local Privacy Boundary) and Invariant 6 (Cloud Licensing Isolation).

ALTER TABLE telemetry_events DROP COLUMN url;
ALTER TABLE telemetry_events DROP COLUMN ip_address;
ALTER TABLE telemetry_events DROP COLUMN location;

