# Privacy Engineering Rules

## Product Promise

PhishGuard AI scans links locally. Production builds must not upload scanned URLs, message contents, notification text, clipboard contents, QR contents, browsing history, or scan history.

## Allowed Network Behavior

Allowed network behavior is limited to:

- Application binary updates.
- Signed rule pack updates.
- Signed policy pack updates.
- Signed model pack updates.
- Signed localization pack updates.
- Application-store distribution behavior required by the platform.

Update requests must not include scanned URLs, message text, notification text, clipboard contents, QR contents, or browsing history.

## Disallowed Production Behavior

- Cloud URL scoring.
- External threat-intelligence lookups from the client.
- Remote analytics.
- Telemetry SDKs.
- Crash-reporting SDKs that upload user data.
- Ad attribution SDKs.
- User tracking.
- Silent diagnostics upload.
- Collection of raw notification bodies.
- Collection of raw clipboard history.

## Local Storage Rules

- Store only what is needed for product behavior.
- Allow users to clear local history.
- Allow users to disable scan history where supported.
- Redact sensitive fields in diagnostics by default.
- Avoid storing raw credentials, OTPs, UPI PINs, tokens, or full sensitive query values.

## Permission Rules

- Optional permissions must have user-facing explanations.
- Android notification access must be explicit and revocable.
- Clipboard scanning must be opt-in.
- iOS and Android claims must match platform capabilities.
- Do not claim system-wide link interception where the platform does not allow it.

## Review Triggers

Privacy review is required for changes involving:

- Network requests.
- Updates.
- Storage.
- Diagnostics.
- Permissions.
- Clipboard.
- Notifications.
- Browser history.
- Scan history.
- Any new dependency.

