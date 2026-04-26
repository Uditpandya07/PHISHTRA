# Dependency Policy

## Purpose

This policy keeps PhishGuard AI compatible with open-source publication, user privacy, and offline-first operation.

## Dependency Rules

1. Prefer standard library and existing approved dependencies.
2. Add a dependency only when it reduces meaningful implementation risk or maintenance burden.
3. Do not add production telemetry, analytics, crash-reporting, ad-attribution, or external URL-scoring SDKs.
4. Do not add dependencies with commercial-use restrictions.
5. Do not add GPL/AGPL dependencies to client-distributed code unless explicitly approved after legal review.
6. Pin versions where the ecosystem supports safe reproducibility.
7. Review transitive dependencies before release.

## Preferred Licenses

- MIT
- Apache-2.0
- BSD-2-Clause
- BSD-3-Clause
- ISC
- MPL-2.0 after compatibility review

## Blocked or Restricted Licenses

- GPL
- AGPL
- SSPL
- Commons Clause
- Non-commercial licenses
- Field-of-use restricted licenses
- Source-available licenses that are not open-source compatible

## Approval Checklist

Before adding a dependency, document:

- Package name and version.
- Purpose.
- License.
- Whether it runs in client code.
- Whether it performs network calls.
- Whether it collects telemetry.
- Whether it touches URLs, messages, notifications, clipboard data, browsing history, or diagnostics.
- Alternatives considered.

## Security Checks

Dependencies must be scanned for known vulnerabilities before release. Critical vulnerabilities are release blockers unless the vulnerable code path is proven unreachable and the risk is explicitly accepted.

