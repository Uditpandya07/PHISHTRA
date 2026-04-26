# PhishGuard AI Documentation

This folder contains the active source-of-truth documents for the standalone, offline-first PhishGuard AI product.

## Active Documents

| Document | Purpose |
|---|---|
| [Business Requirements Document](BUSINESS_REQUIREMENTS_DOCUMENT.md) | Defines product goals, scope, user journeys, functional requirements, non-functional requirements, KPIs, and acceptance criteria. |
| [Technical Architecture Document](TECHNICAL_ARCHITECTURE_DOCUMENT.md) | Defines the offline-first architecture, shared core, platform boundaries, data/update model, privacy, security, and technology choices. |
| [Implementation Plan](IMPLEMENTATION_PLAN.md) | Defines sprint sequencing, tasks, subtasks, deliverables, test gates, and release gates. |

## Engineering Standards

| Document | Purpose |
|---|---|
| [Dependency Policy](DEPENDENCY_POLICY.md) | Defines dependency approval, license, telemetry, and security rules. |
| [Privacy Engineering Rules](PRIVACY_ENGINEERING_RULES.md) | Defines privacy invariants, allowed network behavior, storage rules, and review triggers. |
| [Branching and Release](BRANCHING_AND_RELEASE.md) | Defines branch, pull request, versioning, and release gate expectations. |
| [Platform Limitations](PLATFORM_LIMITATIONS.md) | Summarizes platform constraints that engineering and product copy must respect. |
| [Threat Model](THREAT_MODEL.md) | Placeholder threat model for future expansion. |
| [Privacy Model](PRIVACY_MODEL.md) | Placeholder privacy model for future expansion. |
| [Test Strategy](TEST_STRATEGY.md) | Placeholder test strategy tied to the implementation plan. |

## Current Source of Truth

Use these markdown documents instead of the older BRD/TAD text roadmap. The old `BRD_TAD.txt` file is no longer present in the workspace.

## Product Constraint

PhishGuard AI is designed as a standalone product. Client builds must not rely on external URL-scoring APIs, cloud scanning, telemetry SDKs, remote analytics, or user accounts. The only planned network dependency is signed product, rule, policy, model, and localization updates.
