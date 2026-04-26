# Test Strategy

## Status

Placeholder for Sprint 0. The detailed implementation schedule lives in [Implementation Plan](IMPLEMENTATION_PLAN.md).

## Required Test Layers

- Unit tests.
- Parser/property/fuzz tests.
- Golden corpus tests.
- Rule and pack tests.
- Integration tests.
- Browser end-to-end tests.
- Performance benchmarks.
- License and dependency scans.
- Privacy no-network tests.

## Regression Principles

- Parser panics are release blockers.
- Invalid signed packs must never activate.
- Known phishing fixtures must not silently regress to safe.
- Known legitimate fixtures must not regress to high/critical without approval.
- Production builds must not upload scanned URLs or user message data.
