# scripts/generator/section3_data_schema.py
"""Section 3: Data & Schema Modeling."""

def generate_section3() -> str:
    return """---

## 3. DATA & SCHEMA MODELING

### 3.1 Relational Database Schemas & ORM Modeling (Backend Licensing Service)

The licensing service (`backend/licensing-service`) utilizes SQLAlchemy 2.0 with asynchronous drivers (`asyncpg` for PostgreSQL in production and `aiosqlite` for local dev/testing).

#### 3.1.1 Entity-Relationship Overview

```mermaid
erDiagram
    LICENSES {
        int id PK "autoincrement"
        string license_key UK "UUID v4 (36 chars), indexed"
        string product_tier "browser, android, desktop, ios"
        string status "active, expired, revoked, regenerated (indexed)"
        string device_fingerprint_hash "SHA-256 hex string (256 chars)"
        string device_name "Human label (e.g. Pixel 8)"
        string username "Owner username (indexed)"
        datetime activation_date "First device bind UTC"
        datetime expiry_date "activation_date + 30 days UTC"
        int regeneration_count "Times regenerated"
        int regeneration_limit "Default 3"
        string payment_txn_id "Stripe session/charge ID"
        string notes "Admin / tester notes"
        datetime created_at "Creation timestamp"
        datetime updated_at "Update timestamp"
    }

    USERS {
        int id PK "autoincrement"
        string username UK "Unique username, indexed"
        string password_hash "SHA-256 / bcrypt hash"
        datetime created_at "Registration timestamp"
    }

    CUSTOM_RULES {
        int id PK "autoincrement"
        string username "Owner username, indexed"
        string domain "Target domain string"
        string action "allow or block"
        datetime created_at "Rule creation timestamp"
    }

    TRIALS {
        int id PK "autoincrement"
        string device_fingerprint_hash "SHA-256 hex (64 chars), indexed"
        datetime trial_start_date "Start timestamp UTC"
        datetime trial_end_date "trial_start_date + 30 days UTC"
        datetime created_at "Record creation"
        datetime updated_at "Record update"
    }

    AUDIT_LOGS {
        int id PK "autoincrement"
        string admin_user "Admin username"
        string action "Audit action code"
        string details "Context JSON / string"
        datetime created_at "Audit timestamp"
    }

    TELEMETRY_EVENTS {
        int id PK "autoincrement"
        string platform "browser, android, desktop, ios"
        string event_type "detection, performance"
        string url "Redacted local URI"
        string location "Geographic or local node"
        string ip_address "Client or local loopback"
        string severity "safe, low, medium, high, critical"
        int latency_ms "Execution latency"
        int ram_use_mb "Memory consumption"
        datetime created_at "Event timestamp"
    }

    USERS ||--o{ CUSTOM_RULES : "configures"
    USERS ||--o{ LICENSES : "owns"
```

#### 3.1.2 Relational Model Definitions & Constraints

1. **`licenses` Table**:
   - Primary Key: `id` (Integer, auto-incrementing).
   - Natural Unique Identifier: `license_key` (`VARCHAR(36)`, UUID v4, indexed, non-nullable).
   - Foreign References: `username` references `users.username` logically.
   - Indices:
     - `ix_licenses_license_key` (UNIQUE)
     - `ix_licenses_status` (B-Tree index for filtering active/expired licenses)
     - `ix_licenses_username` (Index for user portal queries)
   - Lifecycle Constraints:
     - `regeneration_count <= regeneration_limit` (Enforced in application logic before key roll).
     - `expiry_date` is initialized upon first activation to `activation_date + timedelta(days=license_expiry_days)`.
2. **`trials` Table**:
   - Purpose: Authoritative server-side tamper-resistant 30-day trial enforcement.
   - Identifier: `device_fingerprint_hash` (`VARCHAR(64)`, SHA-256 hash of opaque client UUID v4, indexed).
   - Invariant: A device fingerprint may appear only once; subsequent trial start requests resume the existing record.
3. **`users` Table**:
   - User authentication accounts for the self-service web portal (`apps/web-dashboard/src/pages/UserPortal.tsx`).
4. **`custom_rules` Table**:
   - Per-user domain override synchronization (allow/block rules).
5. **`audit_logs` Table**:
   - Immutable administrative audit trail capturing all license generation, unbinding, revocation, and rekeying actions.

---

### 3.2 Android Room SQLite Database (Version 4)

Android client data persistence is managed by Room (`AppDatabase.kt`), configured with schema export enabled at `apps/android/app/schemas/com.phishguard.data.AppDatabase/4.json`.

#### 3.2.1 Android Room Schema Table Details

| Table Name | Primary Key | Indices | Columns & Constraints | Purpose |
|---|---|---|---|---|
| **`scan_history`** | `id: Long` (auto) | `scanned_at`<br>`risk_level`<br>`domain` | `url: String`<br>`domain: String`<br>`risk_level: String`<br>`risk_score: Double`<br>`action: String`<br>`result_json: String`<br>`rule_match_count: Int`<br>`scan_duration_ms: Long`<br>`scan_context: Int`<br>`scan_context_label: String`<br>`scanned_at: Long`<br>`is_viewed: Boolean`<br>`is_allowed: Boolean`<br>`is_blocked: Boolean` | History of all manual, share, and notification URL scans |
| **`allow_block_list`** | `id: Long` (auto) | `domain` (UNIQUE)<br>`is_blocked` | `domain: String` (UNIQUE)<br>`is_blocked: Boolean` (false=allow, true=block)<br>`reason: String?`<br>`added_at: Long` | User-managed local domain allowlist and blocklist |
| **`settings`** | `id: Long` (auto) | `key` (UNIQUE) | `key: String` (UNIQUE)<br>`value: String` | Dynamic key-value store for feature toggles & thresholds |
| **`app_monitoring_config`** | `id: Long` (auto) | `package_name` (UNIQUE)<br>`monitoring_enabled`<br>`is_sensitive_app`<br>`is_recommended` | `package_name: String`<br>`app_display_name: String`<br>`monitoring_enabled: Boolean`<br>`badge_display_enabled: Boolean`<br>`is_sensitive_app: Boolean`<br>`is_system_app: Boolean`<br>`is_recommended: Boolean`<br>`last_scan_timestamp: Long`<br>`added_at: Long` | Per-app Accessibility Service screen monitoring rules |
| **`notification_app_config`**| `id: Long` (auto) | `package_name` (UNIQUE)<br>`scanning_enabled`<br>`is_recommended` | `package_name: String`<br>`app_display_name: String`<br>`scanning_enabled: Boolean`<br>`warning_notifications_enabled: Boolean`<br>`block_before_open_enabled: Boolean`<br>`is_recommended: Boolean`<br>`is_system_app: Boolean`<br>`last_scan_timestamp: Long`<br>`added_at: Long` | Per-app NotificationListenerService scanning rules |
| **`threat_history`** | `id: Long` (auto) | `detected_at`<br>`risk_level`<br>`source`<br>`domain`<br>`source_app_package` | `url: String`<br>`domain: String`<br>`risk_level: String`<br>`risk_score: Double`<br>`source: String` (Screen, Notification, Clipboard, VPN)<br>`action_taken: String`<br>`source_app_package: String?`<br>`source_app_name: String?`<br>`conversation_id: String?`<br>`sender_name: String?`<br>`result_json: String`<br>`rule_match_count: Int`<br>`scan_duration_ms: Long`<br>`detected_at: Long`<br>`is_viewed: Boolean` | Unified threat intelligence log across all proactive sensors |

---

### 3.3 Core Rust Data Models & Types (`crates/`)

The shared Rust workspace defines strongly typed data models with serde JSON serialization across crate boundaries:

#### 3.3.1 `pg-url` Models
- **`ParsedUrl`**:
  - `original: String`
  - `scheme: String`
  - `username: Option<String>`
  - `has_password: bool` (boolean flag only — password credentials are scrubbed)
  - `host: String`
  - `port: Option<u16>`
  - `path: String`
  - `query: Option<String>`
  - `query_pairs: Vec<(String, Option<String>)>`
  - `fragment: Option<String>`
- **`NormalizedUrl`**:
  - `original: String`
  - `scheme: String` (normalized lowercase)
  - `normalized_host: String` (punycode ASCII conversion)
  - `display_host: String` (Unicode display-safe)
  - `port: Option<u16>` (None if standard 80/443 port)
  - `normalized_path: String` (percent-decoded, dot-segment resolved)
  - `original_path: String`
  - `normalized_query: Option<String>` (alphabetically sorted keys)
  - `original_query: Option<String>`
  - `query_pairs: Vec<(String, Option<String>)>`
  - `fragment: Option<String>` (stripped for security evaluation)
  - `domain_info: DomainInfo`
  - `is_https: bool`
  - `has_credentials: bool`
  - `unicode_host: Option<String>`
- **`DomainInfo`**:
  - `registrable_domain: Option<String>` (eTLD+1 derived via Public Suffix List)
  - `tld: Option<String>`
  - `public_suffix: Option<String>`

#### 3.3.2 `pg-features` Models
- **`UrlFeatures`**:
  - `domain: DomainFeatures` (subdomain_count, label_count, digit_ratio, hyphen_ratio, has_numeric_label, is_ip_literal, is_localhost, is_unusual_tld, has_excessive_hyphens, brand_like_label_count)
  - `lexical: LexicalFeatures` (url_length, host_length, path_length, query_length, path_segment_count, digit_count, symbol_count, path_entropy, repeated_char_count_host, repeated_char_count_path)
  - `tokens: TokenFeatures` (suspicious keywords in host, path, or query, e.g. "login", "verify", "secure", "banking")
  - `security: SecurityPostureFeatures` (is_https, has_mixed_content, has_credentials)
  - `redirect: RedirectFeatures` (is_known_shortener, has_redirect_param, redirect_target_url)
  - `homograph: HomographFeatures` (is_punycode, has_mixed_scripts, confusable_character_count, target_brand_impersonated)
  - `context: ContextFeatures` (source_channel: BrowserClick, Notification, Sms, QrCode, Clipboard, Share)
- **`ScanContext` (Enum)**:
  - `Background = 0`
  - `BrowserClick = 1`
  - `ClipboardPaste = 2`
  - `QrCode = 3`
  - `Notification = 4`
  - `Sms = 5`
  - `Share = 6`
  - `ManualEntry = 7`

#### 3.3.3 `pg-rules` Models
- **`RuleCategory` (Enum)**: `OfficialAllow`, `OfficialBlock`, `UserAllow`, `UserBlock`, `BrandImpersonation`, `SuspiciousPattern`, `Shortener`, `Redirector`, `MalwareDownload`.
- **`Severity` (Enum & Score)**:
  - `Safe` (0.0)
  - `Low` (0.2)
  - `Medium` (0.5)
  - `High` (0.8)
  - `Critical` (1.0)
- **`CompiledRules`**:
  - `pack_id: String`
  - `version: String`
  - `exact_domains: Vec<String>`
  - `suffix_domains: Vec<String>`
  - `url_hashes: Vec<String>`
  - `brand_entries: Vec<BrandEntry>`
  - `patterns: Vec<PatternEntry>`
  - `entropy_entries: Vec<EntropyEntry>`
  - `category: RuleCategory`
- **`MatchResult`**:
  - `rule_id: String`
  - `category: RuleCategory`
  - `severity: Severity`
  - `description: String`
  - `matched_value: String`

#### 3.3.4 `pg-policy` Models
- **`RiskLevel` (Enum)**: `Safe = 0`, `Low = 1`, `Medium = 2`, `High = 3`, `Critical = 4`.
- **`RiskAction` (Enum)**: `Allow`, `PassiveNotice`, `WarnWithContinue`, `BlockWithOverride`, `BlockNoOverride`.
- **`RiskDecision`**:
  - `risk_level: RiskLevel`
  - `action: RiskAction`
  - `numeric_score: f64` (0.0 to 1.0)
  - `reasons: Vec<ReasonCode>`
  - `matched_signals: Vec<MatchedSignal>`
  - `override_permitted: bool`

#### 3.3.5 `pg-core` Master Result Models
- **`ScanResult`**:
  - `decision: RiskDecision`
  - `normalized_url: NormalizedUrl`
  - `parsed_url: ParsedUrl`
  - `rule_match_count: usize`
  - `scan_duration_ms: Option<u64>`
- **`BatchScanInput`**: `entries: Vec<BatchScanEntry>` where entry has `url: String` and `context: u8`.
- **`BatchScanResult`**: `results: Vec<BatchScanItemResult>`, `total_duration_ms: u64`, `success_count: usize`, `error_count: usize`.

#### 3.3.6 `pg-update` Signed Manifest Models
- **`SignedManifest`**:
  - `manifest_version: String`
  - `pack_type: PackType` (`rule`, `model`, `policy`, `localization`)
  - `author: String`
  - `created_at: String` (ISO 8601)
  - `compatibility: CompatibilityRange` (`min_app_version`, `max_app_version`, `min_core_version`)
  - `min_core_version: String`
  - `checksums: Vec<ResourceChecksum>` (`path: String`, `sha256: String`)
  - `signature: String` (Hex-encoded Ed25519 signature over deterministic canonical JSON)

---

### 3.4 Pydantic DTOs & JSON Schemas (API Contracts)

#### 3.4.1 Licensing Service DTOs (`backend/licensing-service/src/schemas.py`)
- **`GenerateLicenseRequest`**: `product_tier: ProductTier`, `payment_txn_id: Optional[str]`, `notes: Optional[str]`.
- **`GenerateLicenseResponse`**: `license_key: str`, `product_tier: ProductTier`, `status: LicenseStatus`, `message: str`, `activation_instructions: str`.
- **`ValidateLicenseRequest`**: `license_key: str` (36 chars), `device_fingerprint: str` (1-512 chars).
- **`ValidateLicenseResponse`**: `valid: bool`, `status: LicenseStatus`, `product_tier: Optional[ProductTier]`, `days_remaining: int`, `trial_state: TrialState`, `state: str` (computed backward-compatibility property), `message: str`.
- **`ActivateLicenseRequest`**: `license_key: str`, `device_fingerprint: str`, `device_name: Optional[str]`.
- **`ActivateLicenseResponse`**: `success: bool`, `license_key: str`, `product_tier: ProductTier`, `status: LicenseStatus`, `days_remaining: int`, `trial_state: TrialState`, `state: str`, `message: str`.
- **`RegenerateLicenseRequest`**: `license_key: Optional[str]`, `email: Optional[str]` (at least one required).
- **`RegenerateLicenseResponse`**: `success: bool`, `new_license_key: Optional[str]`, `message: str`.
- **`RevokeLicenseRequest`**: `license_key: str`, `reason: Optional[str]`.
- **`RevokeLicenseResponse`**: `success: bool`, `message: str`.
- **`UnbindLicenseRequest`**: `license_key: str`, `reason: str` (mandatory audit trail explanation).
- **`UnbindLicenseResponse`**: `success: bool`, `license_key: str`, `message: str`.
- **`TrialStartRequest`**: `device_fingerprint: str` (1-512 chars).
- **`TrialStartResponse`**: `trial_token: str` (Signed JWT token), `expires_at: datetime`, `days_remaining: int`, `message: str`.
- **`TrialValidateRequest`**: `trial_token: str`, `device_fingerprint: str`.
- **`TrialValidateResponse`**: `valid: bool`, `days_remaining: int`, `state: str`, `message: str`.

#### 3.4.2 Browser Extension Message Contract (`packages/browser-shared/messages.schema.json` & `messages.ts`)
- **`BrowserMessage`**: `{ "type": string, "version"?: string }`.
- **`ScanUrlRequest`**: `{ "type": "SCAN_URL", "version": "1.0", "payload": { "url": string, "tabId": number, "context": number, "extractedAt": string } }`.
- **`ScanUrlResponse`**: `{ "type": "SCAN_URL_RESULT", "version": "1.0", "success": boolean, "result": ScanResult | null, "error": string | null, "scanDurationMs": number | null }`.
- **`ScanBatchRequest`**: `{ "type": "SCAN_BATCH", "version": "1.0", "payloads": ScannedUrlPayload[] }`.
- **`LinkShieldResultsMessage`**: `{ "type": "LINK_SHIELD_RESULTS", "version": "1.0", "tabId": number, "results": Array<{ url, riskLevel, numericScore, explanation, matchedSignalNames, normalizedHost, registrableDomain }>, "chunkIndex": number, "totalChunks": number }`.
- **`NavigationCheckRequest`**: `{ "type": "NAVIGATION_CHECK", "version": "1.0", "url": string, "tabId": number }`.
- **`NavigationCheckResponse`**: `{ "type": "NAVIGATION_CHECK_RESULT", "version": "1.0", "url": string, "shouldProceed": boolean, "riskLevel": string | null, "error": string | null }`.
"""

