# scripts/generator/section4_rulepacks_packages.py
"""Section 4.8 - 4.9: Rulepacks, Compilers, Schemas, and Shared Packages."""

from .common import code_block

def generate_section4_rulepacks_packages() -> str:
    return f"""---

### 4.8 Rulepacks, Compilers & Schemas (`rulepacks/`)

The `rulepacks/` directory houses the offline threat intelligence pipeline used to author, validate, and compile detection rule packs into binary distribution packages.

```
rulepacks/
├── compiler/                   # Compilation tooling & key generators
│   ├── build-rulepacks.py      # Master compiler script (JSON -> .pack)
│   ├── generate-pack-fixtures.py # Generates valid and corrupted fixture packs
│   ├── generate-dev-keys.ps1   # PowerShell Ed25519 development keypair generator
│   └── fixture-gen/            # Rust fixture compiler CLI
├── samples/                    # Authoring source rules
│   ├── base-rules.json         # Foundational global phishing & malware rules
│   ├── india-brand-allowlist.json # Legitimate Indian banking & government domains
│   ├── india-impersonation.json   # Known Indian financial fraud brand impersonators
│   ├── india-scams.json        # Electricity bill & lottery scam URL patterns
│   └── india-shorteners.json   # Region-specific URL shorteners
└── schemas/                    # JSON Schema specifications
    ├── rules.schema.json       # Schema for source rule JSON definitions
    └── manifest.schema.json    # Schema for signed package update manifests
```

#### 4.8.1 Rule Compilation & Cryptographic Packaging
1. **Rule Authoring**: Analysts specify threat rules in JSON under `rulepacks/samples/`. Rules fall into five distinct structural types:
   - `exact_domain`: Exact hostname matching (e.g., `paypal-security-login.com`).
   - `suffix_domain`: Subdomain matching tree (e.g., `.evil-bank.com`).
   - `url_hash`: Normalized URL SHA-256 hash matching.
   - `brand`: Brand name, legitimate domain list, and confusable/homograph target.
   - `pattern`: Regular expression evaluated under strict complexity bounds.
2. **Schema Verification**: Every authoring file is validated against `rules.schema.json` using JSON Schema Draft-07.
3. **Packaging & Signing**: `build-rulepacks.py` aggregates the rule files, computes SHA-256 resource checksums, produces a canonical `manifest.json`, and signs the manifest bytes with an Ed25519 private key. The resulting archive (`.pack`) is deployed to the update CDN.

##### Full Source Code Injection: `rulepacks/schemas/rules.schema.json`
{code_block("rulepacks/schemas/rules.schema.json", "json")}

##### Full Source Code Injection: `rulepacks/schemas/manifest.schema.json`
{code_block("rulepacks/schemas/manifest.schema.json", "json")}

---

### 4.9 Shared Packages & Assets (`packages/`)

```
packages/
├── browser-shared/             # Cross-extension schema contracts
│   └── messages.schema.json    # JSON Schema for browser extension IPC messages
├── ui-shared/                  # Shared styling & internationalization
│   ├── risk-colors.json        # Color design tokens for threat levels
│   ├── warning-copy.md         # Plain-language warning copy guidelines
│   └── locales/                # Localized strings
│       ├── en.json             # English
│       ├── hi.json             # Hindi (हिंदी)
│       ├── bn.json             # Bengali (বাংলা)
│       ├── mr.json             # Marathi (मराठी)
│       └── ta.json             # Tamil (தமிழ்)
└── test-fixtures/              # Shared test datasets and corpora
```

#### 4.9.1 Shared UI Risk Color Tokens (`packages/ui-shared/risk-colors.json`)

```json
{code_block("packages/ui-shared/risk-colors.json", "json")}
```

#### 4.9.2 Localized UI Strings (`packages/ui-shared/locales/en.json`)

```json
{code_block("packages/ui-shared/locales/en.json", "json")}
```
"""

