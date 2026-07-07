# Pack Update & Rollback Test Plan

This document outlines the QA steps for verifying the integrity of rulepack updates, rollbacks, and local history management.

## 1. Pack Update Verification
- Start the application with the default `v1.0.0` rulepack.
- Trigger a manual update to a signed `v2.0.0` test pack.
- **Assertion**: The engine must successfully verify the cryptographic signature of the `v2` pack.
- **Assertion**: Scanning a URL defined *only* in `v2` must trigger the expected warning.

## 2. Pack Rollback Verification
- Force the application to download a deliberately corrupted (invalid signature) `v3.0.0` pack.
- **Assertion**: The engine must reject the `v3` pack during load.
- **Assertion**: The engine must automatically rollback/fallback to the last known good `v2` pack.
- **Assertion**: The UI must display an error but remain functional.

## 3. Override Logging & Local History Deletion
- Scan a dangerous URL and click "Continue Anyway".
- **Assertion**: The override action must be logged locally in the app's history database.
- Navigate to Settings -> "Clear History" and activate it.
- **Assertion**: The local SQLite database or Web Storage must be completely wiped. The history view must show empty state.
