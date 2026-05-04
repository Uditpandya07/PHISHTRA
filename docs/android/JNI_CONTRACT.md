# PhishGuard Android — JNI Bridge Contract

**Version:** 1.0  
**Date:** May 3, 2026  
**Sprint:** 14 (S14-T7)  
**Owner:** AGENT_ANDROID · AGENT_CORE_ENGINE

---

## 1. Overview

This document defines the contract between the Android Kotlin layer and the Rust native detection core via JNI. The bridge is implemented in `RustBridge.kt` (Kotlin) and `pg-ffi` (Rust).

---

## 2. Native Methods

### 2.1 `initScanner()`

```kotlin
companion object {
    init {
        System.loadLibrary("pg_ffi")
    }

    /** Initialise the Rust scanner engine. Must be called once before scanUrl(). */
    external fun initScanner(): Boolean
}
```

**Contract:**
- **Input:** None
- **Output:** `Boolean` — `true` if initialisation succeeded, `false` otherwise
- **Thread safety:** Must be called from the main thread during app startup
- **Side effects:** Loads rule packs, initialises detection engine
- **Error handling:** Returns `false` on failure (e.g., missing rule packs)

### 2.2 `scanUrl(url: String): String`

```kotlin
/** Scan a single URL and return JSON result. */
external fun scanUrl(url: String): String
```

**Contract:**
- **Input:** `url` — The URL to scan (max 2048 characters)
- **Output:** JSON string with the following schema:
  ```json
  {
    "risk_level": "safe" | "low" | "medium" | "high" | "critical",
    "risk_score": 0.0..1.0,
    "matched_signals": ["signal1", "signal2"],
    "matched_rules": ["rule1", "rule2"],
    "explanation": "Explanation text",
    "domain": "example.com",
    "scan_duration_ms": 123
  }
  ```
- **Thread safety:** Safe to call from any thread
- **Error handling:** Returns JSON with `risk_level: "error"` and `explanation` field on failure
- **Performance:** Should complete in < 100ms for typical URLs

### 2.3 `batchScan(urls: Array<String>): String`

```kotlin
/** Scan multiple URLs and return JSON array of results. */
external fun batchScan(urls: Array<String>): String
```

**Contract:**
- **Input:** `urls` — Array of URLs to scan (max 100 per batch)
- **Output:** JSON array of scan result objects (same schema as `scanUrl`)
- **Thread safety:** Safe to call from any thread
- **Performance:** Should complete in < 500ms for 10 URLs

---

## 3. Data Types

### 3.1 Risk Levels

| Level | Value | Color | Description |
|---|---|---|---|
| Safe | `safe` | Green | No phishing signals detected |
| Low | `low` | Green | Minor signals, likely legitimate |
| Medium | `medium` | Yellow | Some phishing signals detected |
| High | `high` | Red | Strong phishing signals detected |
| Critical | `critical` | Red | Confirmed phishing URL |
| Error | `error` | Gray | Scan failed |

### 3.2 Scan Result JSON Schema

```json
{
  "risk_level": "string",
  "risk_score": 0.0,
  "matched_signals": ["string"],
  "matched_rules": ["string"],
  "explanation": "string",
  "domain": "string",
  "scan_duration_ms": 0
}
```

---

## 4. Error Handling

| Error Condition | Behavior |
|---|---|
| `initScanner()` not called | `scanUrl()` returns error JSON |
| Invalid URL format | Returns error JSON with explanation |
| URL > 2048 characters | Returns error JSON |
| Native crash | Caught by `CrashHandler` (S14-T5) |
| Rule pack missing | `initScanner()` returns `false` |

---

## 5. Thread Safety

- `initScanner()` — Must be called from main thread
- `scanUrl()` — Thread-safe, can be called from any coroutine dispatcher
- `batchScan()` — Thread-safe, can be called from any coroutine dispatcher

---

## 6. Memory Management

- Rust allocates and deallocates memory internally
- JSON strings are returned to Kotlin and garbage-collected normally
- No manual memory management required on Kotlin side
- JNI bridge minimises object allocations across boundary

---

## 7. Version Compatibility

| Android SDK | Rust Bridge Version | Notes |
|---|---|---|
| API 26+ | 1.0 | Minimum supported |
| API 29+ | 1.0 | Full support |
| API 34+ | 1.0 | Full support with latest features |

---

## 8. Testing

- Unit tests in `ScannerServiceTest.kt` verify JSON parsing
- Integration tests verify end-to-end scan flow
- Golden corpus tests verify result consistency with core baseline
