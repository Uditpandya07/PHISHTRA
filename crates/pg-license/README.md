# pg-license

Shared licensing client contract for PhishGuard AI.

This crate defines the shared types that all platform consumers (browser, Android, iOS, desktop) use to interact with the PhishGuard Licensing Service.

## Ownership

**Owner:** `AGENT_BACKEND_LICENSING` (defined in `.agents/AGENT_BACKEND_LICENSING.md`)

## Scope

- `LicenseState`, `ProductTier` — Enums describing license lifecycle states.
- `LicenseValidationResult` — Result of a key + device fingerprint validation.
- `ActivationPayload`, `ActivationResult` — Payload and result for license activation.
- `RegeneratePayload`, `RegenerateResult` — Payload and result for key regeneration.
- `LicenseError` — Error types with human-readable summaries and retry hints.

## Constraints

- **RULE-B4:** This crate MUST NOT be imported by any scanner crate (`pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`, `pg-explain`).
- **RULE-D2:** The HTTP client is gated behind the `licensing-client` feature flag.
- **Privacy invariant:** Device fingerprints are hashed before transmission. No raw hardware identifiers.
- **WASM-compatible:** Core types compile for WASM targets (without the `licensing-client` feature).

## Usage

```rust
use pg_license::{
    LicenseState, LicenseValidationResult, ProductTier,
};

let result = LicenseValidationResult {
    state: LicenseState::TrialActive,
    days_remaining: 28,
    product_tier: Some(ProductTier::Browser),
    message: "License is valid".to_string(),
};

if result.is_valid() {
    println!("Scanner is active for {}", result.days_remaining);
}
```

## API Contract

The types here map to the backend API defined in `backend/licensing-service/api-spec.yaml`.

| pg-license type | Backend schema | API endpoint |
|---|---|---|
| `LicenseValidationResult` | `ValidateLicenseResponse` | `POST /api/v1/licenses/validate` |
| `ActivationPayload` | `ActivateLicenseRequest` | `POST /api/v1/licenses/activate` |
| `ActivationResult` | `ActivateLicenseResponse` | `POST /api/v1/licenses/activate` |
| `RegeneratePayload` | `RegenerateLicenseRequest` | `POST /api/v1/licenses/regenerate` |
| `RegenerateResult` | `RegenerateLicenseResponse` | `POST /api/v1/licenses/regenerate` |
| `ProductTier` | `ProductTier` | (enum) |
| `LicenseState` | `TrialState` | (derived) |

## Feature Flags

- `licensing-client` — Enables HTTP client for contacting the licensing service (default: off).
