# Regional Pack Build and Validation Workflow

## Overview
This document outlines the standard operating procedure for building, signing, and validating regional rule packs (e.g., the India Regional Pack) for the Phishtra offline-first engine.

## 1. Brand Allowlist Review Process
To prevent malicious domains from being incorrectly added to the allowlist, all entries in regional allowlists (e.g., `india-brand-allowlist.json`) must undergo a strict review process:
- **Two-Party Approval**: Every addition or modification must be reviewed by at least two authorized data engineers.
- **Verification**: The reviewer must independently verify the domain belongs to the claimed entity (e.g., via WHOIS, official government directories, or secure TLS certificate inspection).

## 2. False-Positive Review Checklist
If the CI validation fails due to a False Positive (FP) rate exceeding the 1.0% threshold, follow these steps to investigate and resolve:
1. **Identify the Trigger**: Check the evaluation report to see which legitimate URL was flagged and which rule ID triggered it.
2. **Review the Rule**: Analyze the regex pattern. Is it too broad? Does it accidentally catch a legitimate path?
3. **Refine Pattern**: Narrow the regex pattern to be more specific to the phishing template.
4. **Update Allowlist**: If the flagged domain is a major legitimate service that is commonly used in regional URLs (e.g., a regional URL shortener like `t.co` that is generally safe but abused), consider adjusting the risk_level or adding it to the allowlist.

## 3. Corpus Update Process
Maintaining an up-to-date test corpus is critical. When adding new URLs to `test-fixtures/urls/regional-india.jsonl` or `phishing.jsonl`:
- Ensure the file is strictly JSONL (one valid JSON object per line).
- Ensure each entry has an `expected_risk` field ("safe", "medium", "high", "critical").
- Ensure each phishing entry has an `expected_rules` array containing the rule IDs expected to match.

## 4. Pack Signing Workflow
The pack must be cryptographically signed before the engine will load it:
1. **Combine**: The CI script (`scripts/build_india_pack.sh`) merges the modular JSON files into a single compilation unit.
2. **Compile**: `generate-pack-fixtures.py` validates the combined JSON against `rules.schema.json`.
3. **Sign**: The `pg-pack-signer` Rust binary signs the compiled JSON using the private key (`private_key.pem`) and outputs a `.signed.pack`.
4. **Distribute**: The `.signed.pack` is then distributed via the application bundle or local update mechanism.
