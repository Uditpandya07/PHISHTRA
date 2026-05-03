-- Migration 002: Add notes column to licenses table
--
-- Adds a free-text notes field for recording tester information,
-- admin comments, or any other metadata associated with a license key.
--
-- Privacy invariant:
--   - Notes MUST NOT contain scanned URLs, browsing history, or user messages.
--   - Notes are intended for tester name/email mapping and admin reference only.
--
-- Applied by: init_db() during local dev / Alembic in production.

ALTER TABLE licenses ADD COLUMN notes TEXT;

-- Update the trigger to include notes in the updated_at auto-update
-- (the existing trigger already handles all columns, no change needed)
