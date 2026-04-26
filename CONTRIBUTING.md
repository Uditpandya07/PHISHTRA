# Contributing

Thank you for working on PhishGuard AI. This project is privacy-first and offline-first; those constraints are part of the product, not optional implementation details.

## Core Rules

- Do not add external URL-scoring, cloud scanning, analytics, telemetry, crash-reporting, or ad-attribution SDKs to production code.
- Do not upload scanned URLs, messages, notification text, clipboard contents, QR contents, browsing history, or scan history.
- Prefer shared Rust core logic over duplicating detection behavior inside platform apps.
- Keep changes scoped to the task or sprint item.
- Add or update tests for behavioral changes.
- Document public APIs, data formats, and pack formats.

## Development Flow

1. Create a branch from `main`.
2. Make focused changes.
3. Run the relevant local checks.
4. Open a pull request using the PR template.
5. Address review comments.
6. Merge only after required checks pass.

## Review Expectations

Every pull request should answer:

- What changed?
- Which requirement or sprint task does it support?
- What tests were added or updated?
- Does it add a dependency?
- Does it affect privacy, security, storage, updates, or permissions?
- Does it introduce any network behavior?

## Testing Expectations

- Core changes require unit tests.
- Parser and rule changes require fixture coverage.
- Risk decision changes require golden corpus updates.
- UI changes require interaction or snapshot tests where practical.
- Security-sensitive changes require reviewer attention from engineering/security.

## Dependency Expectations

New dependencies must follow [Dependency Policy](docs/DEPENDENCY_POLICY.md). GPL/AGPL dependencies are not allowed in client-distributed code unless explicitly approved after legal review.

