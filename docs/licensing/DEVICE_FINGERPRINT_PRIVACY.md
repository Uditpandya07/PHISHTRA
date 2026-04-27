# Device Fingerprint Privacy Design

**Version:** 1.0  
**Last Updated:** April 27, 2026

---

## 1. Purpose

Device fingerprinting is used solely for license enforcement — preventing a single license from being used on multiple devices simultaneously while supporting legitimate device changes via an admin override flow.

**Privacy invariant:** Device fingerprints must never allow tracking users across apps or services. The fingerprint must be anonymised before transmission and storage.

---

## 2. Design Principles

| Principle | Implementation |
|---|---|
| Minimal collection | Only a hashed device fingerprint + optional human-readable device name is stored |
| No raw identifiers | Raw hardware serial numbers, MAC addresses, IMEI, or Android ID are NEVER stored |
| Hashing before storage | Fingerprints are SHA-256 hashed before being stored in the database |
| No cross-app tracking | The fingerprint is derived from application-scoped identifiers, not device-wide persistent IDs |
| Local derivation | The fingerprint is derived on the client device, never sent to the server first |
| Uninstall clears data | Fingerprint cache is cleared on app uninstall |

---

## 3. Fingerprint Derivation

The device fingerprint should be derived from stable, non-sensitive, application-scoped identifiers.

### Recommended Sources (per platform)

| Platform | Recommended Source | Notes |
|---|---|---|
| Browser Extension | `chrome.storage.local` generated UUID | Persisted for the extension's lifetime; cleared on uninstall |
| Android | `Context.getPackageManager().getPackageInfo()` + Android ID (hashed) | Android ID resets on factory reset |
| iOS | `UIDevice.current.identifierForVendor` | Resets on app reinstall from same vendor |
| Desktop | Machine SID or generated UUID stored in app data | App-scoped, not a global hardware binding |

### What NOT to Use

- Raw MAC addresses
- IMEI / MEID
- Serial numbers (hardware, BIOS, motherboard)
- Advertising ID (IDFA, GAID)
- Persistent cross-app device tokens

### Example Derivation (Python for reference)

```python
import hashlib
import platform

def derive_fingerprint(platform_id: str, app_secret: str) -> str:
    """Derive a stable, hashed device fingerprint.

    Args:
        platform_id: A platform-specific stable ID (see table above).
        app_secret: An application-scoped salt to prevent rainbow table attacks.

    Returns:
        A SHA-256 hex digest of the combined fingerprint.
    """
    raw = f"{platform_id}:{app_secret}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()
```

---

## 4. Server-Side Handling

- **Storage:** Only `device_fingerprint_hash` (SHA-256) is stored in the database. Raw fingerprints are never persisted.
- **Comparison:** Validation compares the hash of the provided fingerprint against the stored hash.
- **Logging:** Raw fingerprints are never included in audit logs or error messages.
- **Admin UI:** Only the first 16 characters of the hash are displayed to administrators.

---

## 5. Device Change Override

When a user genuinely changes devices (e.g., lost phone, laptop upgrade), an admin can unbind the license from the old device fingerprint. This:

1. Resets the `device_fingerprint_hash` and `device_name` to `NULL`
2. Preserves the `expiry_date` so the user doesn't lose remaining time
3. Allows the user to re-activate on a new device
4. Does NOT reset the 30-day trial timer

This flow is documented in the admin portal guide (`docs/licensing/ADMIN_PORTAL_GUIDE.md`).

---

## 6. Security Considerations

| Threat | Mitigation |
|---|---|
| Fingerprint collision | SHA-256 provides negligible collision probability |
| Fingerprint spoofing | Fingerprint is combined with app-specific salt |
| Brute-force regeneration | Regeneration is rate-limited (5/minute) and requires knowledge of license key or email |
| Database leak | Only hashed fingerprints are stored — raw device IDs require 2^256 hash preimage |
| Cross-app tracking | Fingerprint is application-scoped, not a device-wide persistent identifier |

---

## 7. Testing Checklist

- [ ] Fingerprint is stable across app restarts
- [ ] Fingerprint changes on app uninstall + reinstall
- [ ] Fingerprint changes on factory reset (platform-dependent)
- [ ] Server never receives raw fingerprint without hashing
- [ ] Admin portal shows only truncated hash
- [ ] Audit logs do not contain raw fingerprint values
- [ ] Unbind flow correctly resets binding without affecting expiry
