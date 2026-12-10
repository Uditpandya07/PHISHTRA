# Evaluation Data Sources & License Audit

This document records the provenance, fetch dates, and verbatim license/terms of every dataset considered for Phishtra evaluation. **No raw datasets or URL lists are committed to the repository.**

---

## Summary Table

| Source | Role | Fetch Date | Commercial / Product Dev Status | Action in Harness |
|---|---|---|---|---|
| **PhishTank** (`phishtank_online.csv`) | Phishing URLs + submission timestamps | 2026-12-07 | **Usable commercially** | Default phishing stratum & fresh (`<=30d`) age breakdown |
| **Phishing.Database** (`Phishing-Database/Phishing.Database`) | Phishing domains/URLs | 2026-12-07 (terms checked) | **Usable commercially (MIT)** | Permitted candidate feed |
| **OpenPhish** (`openphish.com`) | Phishing URLs | 2026-12-07 | **Forbidden for commercial / detection / product dev** | **Excluded by default**; opt-in only via `EVAL_INCLUDE_OPENPHISH=1` with warning; excluded from all tuning & gates |
| **URLhaus / abuse.ch** (`abuse.ch`) | Malware/phishing URLs | 2026-12-07 (terms checked) | **Unclear / Paid for commercial** | Not used |
| **PhishStats** (`phishstats.info`) | Phishing URLs | 2026-12-07 (terms checked) | **Unclear / Bulk scraping restricted** | Not used |
| **Wikimedia (`real_wiki`)** (`exturlusage` API) | Real benign URLs with paths/queries | 2026-12-07 | **Unclear** (CC BY-SA 4.0 data vs ToU commercial/scraping wording) | Diagnostic benign stratum (`real_wiki`) |
| **Algolia HN (`real_hn`)** (`hn.algolia.com/api`) | Real benign URLs with paths/queries | 2026-12-07 | **Unclear** (no explicit API license text) | Diagnostic benign stratum (`real_hn`) |
| **Tranco** (`tranco-list.eu`) | Top domain list (legacy/templated benign) | 2026-12-07 (terms checked) | **Unclear** (`tranco-list.eu/information` returned HTTP 404) | Legacy/templated diagnostic stratum only |
| **Self-authored CI fixture** (`crates/pg-core/tests/fixtures/`) | Clean CI regression fixture | 2026-12-07 | **100% First-party / Apache-2.0 or MIT (repo license)** | Committed & gated in CI |

---

## Verbatim Terms & Quotes

### 1. PhishTank
- **Terms URL:** `https://phishtank.com/terms.php`
- **Status:** Usable commercially (no warranty)
- **Quote:**
  > "from the Site and the Service are available for commercial use without charge. The data is not warrantied in any way for accuracy."

### 2. Phishing.Database
- **License URL:** `https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/LICENSE`
- **Status:** Usable commercially (MIT License)
- **Quote:**
  > "Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so"

### 3. OpenPhish
- **Terms URL:** `https://openphish.com/terms.html`
- **Status:** **NOT usable commercially** (forbidden for detection/security/product development)
- **Quote:**
  > "You agree not to use any part of the Services for any commercial purposes, including, but not limited to, security operations, threat intelligence, detection, enrichment, product development..."

### 4. URLhaus (abuse.ch)
- **Terms URL:** `https://abuse.ch/terms-of-use/`
- **Status:** Unclear / Commercial subscription required
- **Quote:**
  > "4.1. Use of the Platforms listed below by companies, networks, or individuals with commercial or for-profit needs may require a paid subscription, which will be managed by Spamhaus, and will be..."

### 5. PhishStats
- **Terms URL:** `https://phishstats.info` (Terms of Service)
- **Status:** Unclear / Restricted (free tier capped at 50 requests/day/IP; programmatic API scraping prohibited on free/premium tiers; bulk historical downloads restricted to Enterprise tier).

### 6. Wikimedia (`real_wiki`)
- **Terms URL:** `https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use`
- **Status:** Unclear for automated commercial scraping (CC BY-SA 4.0 applies to content reuse, while ToU restricts *"promotional or commercial purpose not explicitly approved by the Wikimedia Foundation"*).

### 7. Algolia HN (`real_hn`) & Tranco
- **Algolia HN (`hn.algolia.com/api`):** No explicit license/terms file found at the API endpoint; marked **Unclear**.
- **Tranco (`tranco-list.eu/information`):** Returned HTTP 404 on verification; marked **Unclear**.

---

## Regression Gates: Public CI vs. Local / Private-CI Mode

- **Public CI (`regression-only`, not detection performance):** `cargo test -p pg-core --test ci_fixture_gate` evaluates the 200-URL first-party synthetic fixture in `crates/pg-core/tests/fixtures/` (`ci_benign_urls.txt` / `ci_phish_urls.txt`) solely to catch code regressions in CI. **These numbers must never be cited externally as detection performance.**
- **Local / Private-CI Full-Dataset Mode:** With PhishTank and benign URL files placed under `target/` (excluded from git), run:
  ```powershell
  $env:EVAL_BENIGN_STRATA = "real_hn=target/fair_benign_real.txt,real_wiki=target/fair_benign_real_wiki.txt,sso=target/fair_benign_sso.txt,templated=target/fair_eval_benign.txt"
  $env:EVAL_PHISH_STRATA = "phishtank=target/phishtank_urls.txt"
  $env:EVAL_DEDUP_OLD = "1"
  $env:EVAL_ASSERT_GATES = "1"
  cargo run -p pg-core --release --example eval_harness
  ```
  (Note: OpenPhish is excluded by default; `EVAL_INCLUDE_OPENPHISH=1` is opt-in for non-commercial research only and is never used in gates.)

## Local-Only Dogfood Mode

To scan a local URL list (such as exported browser history, one `http://`/`https://` URL per line) **100% offline with zero disk writes**:
```powershell
$env:EVAL_DOGFOOD_FILE = "C:\path\to\history_urls.txt"
cargo run -p pg-core --release --example eval_harness
```
This prints aggregate verdict counts and flagged URLs to the terminal only. URLs are never written to disk unless `EVAL_DOGFOOD_WRITE=<out_path>` is explicitly set.

> **Legacy 100k Gate Note:** Reverting the non-significant `.php / wp-content / user-content` redirect clause deliberately drops ~66 legacy TPs (`16,386 -> 16,320` before action calibration) on the old 50k phishing set, because those URLs came from 2–3 legacy campaigns and yielded `n01 = 0, n10 = 0` on held-out TEST (`McNemar p = 1.0`).
