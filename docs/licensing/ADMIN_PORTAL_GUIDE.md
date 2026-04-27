# PhishGuard Licensing Admin Portal Guide

**Version:** 1.0  
**Last Updated:** April 27, 2026  
**Location:** `backend/licensing-service/portal/` (served at `/portal`)

---

## 1. Overview

The PhishGuard Licensing Admin Portal is a web-based single-page application for managing license keys. It enables administrators to view, search, revoke, and unbind licenses from devices without needing direct database access or API calls.

**RULE-A1:** The portal requires authentication. All requests require a valid admin API key. There are no publicly accessible admin endpoints.

---

## 2. Accessing the Portal

### Prerequisites

- The licensing service must be running (see `docker/README.md`)
- You must have a valid admin API key (configured via `PG_LICENSING_ADMIN_API_KEY` environment variable)

### URL

```
http://localhost:8080/portal
```

### Login

1. Open the portal URL in a browser.
2. Enter your admin API key in the password field.
3. Click **Sign In** (or press Enter).

The API key is stored in `sessionStorage` for the duration of your browser session. Closing the tab or clicking **Sign Out** clears the stored key.

---

## 3. Dashboard

### Stats Bar

The top of the dashboard displays four summary cards:

| Card | Description |
|---|---|
| Total Licenses | Total number of licenses in the database |
| Active | Licenses currently in `active` status |
| Expired | Licenses that have passed their 30-day expiry |
| Revoked | Licenses that have been manually revoked |

Stats are fetched by loading all licenses (up to 1000) and computing counts client-side.

### Search and Filter

- **Search input:** Filters the currently loaded page by license key (partial match), device name, product tier, or status.
- **Status dropdown:** Server-side filter. Select `Active`, `Expired`, `Revoked`, or `Regenerated` to reload the page with only those licenses.

### Refresh Button

Click **Refresh** to reload license data from the API.

---

## 4. License Table

The table displays the following columns:

| Column | Description |
|---|---|
| License Key | First 8 characters of the UUID (hover for full key) |
| Tier | Product tier badge (`browser`, `android`, `desktop`, `ios`) |
| Status | Color-coded badge: green (active), yellow (expired), red (revoked), blue (regenerated) |
| Device | Human-readable device name (or "Not bound") |
| Days Left | Days remaining before expiry (or "Expired") |
| Regens | Regeneration count out of limit (e.g., `0 / 3`) |
| Created | Date the license was created |
| Actions | Buttons for details, revoke, and unbind |

### Pagination

- 50 licenses per page.
- Use **← Prev** and **Next →** buttons to navigate.
- The "Next" button is disabled when fewer than 50 results are returned (end of data).

---

## 5. Actions

### 👁️ View Details

Opens a modal showing all fields for a license:

- License key (full UUID)
- Product tier
- Status (with color badge)
- Device name
- Device fingerprint hash (first 16 characters)
- Days remaining
- Activation date
- Expiry date
- Regeneration count / limit
- Created date

### ⛔ Revoke License

1. Click the red **⛔** button on an active license row.
2. A confirmation modal appears explaining the consequences.
3. Enter a **reason** for revocation (required — for audit trail compliance).
4. Click **Confirm Revoke**.
5. On success, the license status changes to `revoked` and the table refreshes.

**Important:** Revocation is irreversible. The user will no longer be able to validate or activate this license.

### 🔓 Unbind Device (Device Change Override)

1. Click the **🔓** button on an active license row.
2. A confirmation modal appears explaining the unbinding behavior.
3. Enter a **reason** for unbinding (required — for audit trail compliance).
4. Click **Confirm Unbind**.
5. On success, the license's device binding is reset while preserving expiry date. The table refreshes.

**Note:** Unbinding does NOT reset the 30-day timer. The user retains their remaining time. Use this for genuine device changes (e.g., lost phone, upgraded laptop).

---

## 6. Security

- **Authentication:** API key via `X-Admin-Key` header.
- **No admin data stored:** The portal never stores or displays scanned URLs, browsing history, or user messages.
- **Device fingerprints:** Only the first 16 characters of the hashed fingerprint are shown in the UI.
- **Session:** API key is stored in `sessionStorage` (cleared on tab close).
- **Rate limiting:** Admin endpoints are rate-limited to prevent brute-force attacks.

---

## 7. Troubleshooting

| Problem | Likely Cause | Solution |
|---|---|---|
| "Unauthorized — check your API key" | Missing or invalid API key | Verify `PG_LICENSING_ADMIN_API_KEY` matches the key you're entering |
| Portal returns 404 | Service not running or portal not mounted | Ensure the `portal/` directory exists and restart the service |
| Table shows "Loading..." indefinitely | Network issue or server error | Check browser dev tools (F12 → Network tab) for error responses |
| Stats show 0 but table has data | Stats fetch failed (non-critical) | Click **Refresh** to retry |
| Revoke/Unbind fails | License may be in invalid state | Verify license is `active` and not already revoked/regenerated |

---

## 8. Development Notes

- The portal is a plain HTML/CSS/JS SPA with zero external dependencies.
- All API calls use the Fetch API and assume same-origin requests.
- To serve the portal via a different path, update the `StaticFiles` mount in `main.py`.
- The portal is intentionally stateless — all state is held in-memory JavaScript.
