# Security Policy

PhishGuard AI is a security product, so the project treats privacy and security regressions as product defects.

## Supported Status

The project is in early development. No production release is currently supported.

## Reporting a Vulnerability

Until a formal security contact is established, report suspected vulnerabilities privately to the project owner.

Do not publicly disclose:

- Update signing weaknesses.
- Pack verification bypasses.
- Parser crashes that could be exploited.
- URL classification bypasses that expose users to active harm.
- Privacy leaks involving URLs, messages, notifications, clipboard contents, or browsing history.

## Security Principles

- Local scanning by default.
- No production telemetry.
- No external URL-scoring APIs.
- Signed update packs.
- Fail closed for invalid packs.
- Avoid HTTPS man-in-the-middle behavior.
- Never store raw sensitive message bodies.
- Redact sensitive data in diagnostics by default.

## Security-Sensitive Areas

- URL parser and canonicalizer.
- Rule engine and pattern matching.
- Policy engine.
- Pack signing and activation.
- Browser navigation interception.
- Android notification access.
- Clipboard scanning.
- Diagnostics export.

