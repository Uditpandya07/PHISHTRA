/**
 * PhishGuard Licensing Control Portal
 *
 * Single-page application for:
 *   - Viewing all licenses (paginated, filterable)
 *   - Searching by license key, device name, or tier
 *   - Revoking license keys
 *   - Unbinding devices (admin override for device changes)
 *   - Viewing license details
 *
 * Privacy invariants:
 *   - Only license metadata is displayed (license keys, hashed device
 *     fingerprints, activation timestamps).
 *   - No scanned URLs, browsing history, or user messages are ever shown.
 *   - Device fingerprints shown are SHA-256 hashes — never raw hardware IDs.
 */

// ── Configuration ────────────────────────────────────────────────────────

const API_BASE = ""; // Same-origin (served from FastAPI)

// ── State ────────────────────────────────────────────────────────────────

let state = {
    apiKey: "",
    licenses: [],
    currentPage: 1,
    pageSize: 50,
    totalCount: 0,
    searchQuery: "",
    statusFilter: "",
};

// ── DOM references ───────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

const dom = {
    authGate: $("auth-gate"),
    app: $("app"),
    apiKeyInput: $("api-key-input"),
    authSubmit: $("auth-submit"),
    authError: $("auth-error"),
    logoutBtn: $("logout-btn"),
    connectionStatus: $("connection-status"),

    statTotal: $("stat-total"),
    statActive: $("stat-active"),
    statExpired: $("stat-expired"),
    statRevoked: $("stat-revoked"),
    statRegenerated: $("stat-regenerated"),
    statTotalRegens: $("stat-total-regens"),

    searchInput: $("search-input"),
    statusFilter: $("status-filter"),
    refreshBtn: $("refresh-btn"),

    tableBody: $("license-table-body"),
    prevPage: $("prev-page"),
    nextPage: $("next-page"),
    pageInfo: $("page-info"),

    modalOverlay: $("modal-overlay"),
    modalContent: $("modal-content"),

    /* Tab bar */
    tabBar: document.querySelector(".tab-bar"),
    analyticsDashboard: $("analytics-dashboard"),
    expiryGrid: $("expiry-grid"),
    tierGrid: $("tier-grid"),
};


// ── API helpers ──────────────────────────────────────────────────────────

function apiHeaders() {
    return {
        "Content-Type": "application/json",
        "X-Admin-Key": state.apiKey,
    };
}

async function apiGet(path) {
    const res = await fetch(`${API_BASE}${path}`, {
        method: "GET",
        headers: apiHeaders(),
    });
    if (res.status === 401 || res.status === 403) {
        throw new Error("Unauthorized — check your API key");
    }
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Request failed (${res.status})`);
    }
    return res.json();
}

async function apiPost(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: apiHeaders(),
        body: JSON.stringify(body),
    });
    if (res.status === 401 || res.status === 403) {
        throw new Error("Unauthorized — check your API key");
    }
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || `Request failed (${res.status})`);
    }
    return res.json();
}

// ── Toast notifications ──────────────────────────────────────────────────

function showToast(message, type = "success") {
    const existing = document.querySelector(".toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}

// ── Auth management ──────────────────────────────────────────────────────

function isAuthenticated() {
    return state.apiKey.length > 0;
}

function checkSavedKey() {
    const saved = sessionStorage.getItem("phishguard_admin_key");
    if (saved) {
        state.apiKey = saved;
        return true;
    }
    return false;
}

function saveKey(key) {
    sessionStorage.setItem("phishguard_admin_key", key);
    state.apiKey = key;
}

function clearKey() {
    sessionStorage.removeItem("phishguard_admin_key");
    state.apiKey = "";
}

function showAuthGate() {
    dom.authGate.classList.remove("hidden");
    dom.app.classList.add("hidden");
    dom.apiKeyInput.value = "";
    dom.authError.textContent = "";
    dom.apiKeyInput.focus();
}

function showApp() {
    dom.authGate.classList.add("hidden");
    dom.app.classList.remove("hidden");
}

// ── Data loading ─────────────────────────────────────────────────────────

async function loadLicenses() {
    try {
        dom.tableBody.innerHTML =
            '<tr><td colspan="8" class="loading-cell">Loading licenses...</td></tr>';

        const offset = (state.currentPage - 1) * state.pageSize;
        let url = `/api/v1/licenses?skip=${offset}&limit=${state.pageSize}`;
        if (state.statusFilter) {
            url += `&status=${encodeURIComponent(state.statusFilter)}`;
        }

        const licenses = await apiGet(url);
        state.licenses = Array.isArray(licenses) ? licenses : [];
        state.totalCount = state.licenses.length;

        renderTable();
        updatePagination();
        updateStats();
        dom.connectionStatus.className = "status-badge status-ok";
        dom.connectionStatus.textContent = "Connected";
    } catch (err) {
        dom.tableBody.innerHTML =
            `<tr><td colspan="8" class="loading-cell">⚠️ ${escapeHtml(err.message)}</td></tr>`;
        dom.connectionStatus.className = "status-badge status-error";
        dom.connectionStatus.textContent = "Error";
        showToast(err.message, "error");
    }
}

async function updateStats() {
    try {
        const allLicenses = await apiGet(`/api/v1/licenses?limit=1000`);
        const list = Array.isArray(allLicenses) ? allLicenses : [];
        const total = list.length;
        const active = list.filter((l) => l.status === "active").length;
        const expired = list.filter((l) => l.status === "expired").length;
        const revoked = list.filter((l) => l.status === "revoked").length;
        const regenerated = list.filter((l) => l.status === "regenerated").length;
        const totalRegens = list.reduce((sum, l) => sum + (l.regeneration_count || 0), 0);

        dom.statTotal.querySelector(".stat-value").textContent = total;
        dom.statActive.querySelector(".stat-value").textContent = active;
        dom.statExpired.querySelector(".stat-value").textContent = expired;
        dom.statRevoked.querySelector(".stat-value").textContent = revoked;
        dom.statRegenerated.querySelector(".stat-value").textContent = regenerated;
        dom.statTotalRegens.querySelector(".stat-value").textContent = totalRegens;
    } catch {
        // Stats are non-critical; leave as-is
    }
}


// ── Table rendering ──────────────────────────────────────────────────────

function statusClass(status) {
    const map = {
        active: "status-active",
        expired: "status-expired",
        revoked: "status-revoked",
        regenerated: "status-regenerated",
    };
    return map[status] || "";
}

function escapeHtml(text) {
    if (!text) return "—";
    const div = document.createElement("div");
    div.textContent = String(text);
    return div.innerHTML;
}

function truncateKey(key) {
    if (!key || key.length <= 8) return key || "—";
    return key.substring(0, 8) + "…";
}

function formatDate(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function renderTable() {
    if (state.licenses.length === 0) {
        dom.tableBody.innerHTML =
            '<tr><td colspan="8" class="loading-cell">No licenses found</td></tr>';
        return;
    }

    let html = "";
    for (const lic of state.licenses) {
        const daysLeft = lic.days_remaining !== undefined ? lic.days_remaining : "—";
        const dayDisplay =
            daysLeft === "—"
                ? "—"
                : daysLeft <= 0
                ? "Expired"
                : `${daysLeft} day${daysLeft !== 1 ? "s" : ""}`;

        html += `
            <tr>
                <td>
                    <span class="key-display key-truncated" title="${escapeHtml(lic.license_key)}">
                        ${escapeHtml(truncateKey(lic.license_key))}
                    </span>
                </td>
                <td><span class="tier-badge">${escapeHtml(lic.product_tier)}</span></td>
                <td>
                    <span class="status-badge-cell ${statusClass(lic.status)}">
                        ${escapeHtml(lic.status)}
                    </span>
                </td>
                <td>
                    ${lic.device_name ? escapeHtml(lic.device_name) : '<span style="color: var(--text-secondary)">Not bound</span>'}
                </td>
                <td>${dayDisplay}</td>
                <td>${lic.regeneration_count || 0} / ${lic.regeneration_limit || 3}</td>
                <td>${formatDate(lic.created_at)}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-small" onclick="viewDetails('${escapeHtml(lic.license_key)}')">👁️</button>
                        ${
                            lic.status === "active"
                                ? `
                            <button class="btn-small" style="color: var(--danger)" onclick="revokeLicense('${escapeHtml(lic.license_key)}')">⛔</button>
                            <button class="btn-small" onclick="unbindDevice('${escapeHtml(lic.license_key)}')">🔓</button>
                            `
                                : ""
                        }
                    </div>
                </td>
            </tr>
        `;
    }
    dom.tableBody.innerHTML = html;
}

function updatePagination() {
    dom.pageInfo.textContent = `Page ${state.currentPage}`;
    dom.prevPage.disabled = state.currentPage <= 1;
    dom.nextPage.disabled = state.licenses.length < state.pageSize;
}

// ── Actions: Revoke, Unbind, View Details ────────────────────────────────

async function viewDetails(licenseKey) {
    try {
        const lic = state.licenses.find((l) => l.license_key === licenseKey);
        if (!lic) {
            showToast("License not found in current view", "error");
            return;
        }

        const daysLeft =
            lic.days_remaining !== undefined
                ? lic.days_remaining <= 0
                    ? "Expired"
                    : `${lic.days_remaining} day${lic.days_remaining !== 1 ? "s" : ""}`
                : "—";

        dom.modalContent.innerHTML = `
            <h2>🔑 License Details</h2>
            <div class="detail-row">
                <span class="detail-label">License Key</span>
                <span class="detail-value key-display">${escapeHtml(lic.license_key)}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Product Tier</span>
                <span class="detail-value">
                    <span class="tier-badge">${escapeHtml(lic.product_tier)}</span>
                </span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Status</span>
                <span class="detail-value">
                    <span class="status-badge-cell ${statusClass(lic.status)}">${escapeHtml(lic.status)}</span>
                </span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Device Name</span>
                <span class="detail-value">${lic.device_name ? escapeHtml(lic.device_name) : "Not bound"}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Device Fingerprint (hash)</span>
                <span class="detail-value key-display" style="font-size: 0.75rem">
                    ${lic.device_fingerprint_hash ? escapeHtml(lic.device_fingerprint_hash.substring(0, 16) + "…") : "—"}
                </span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Days Remaining</span>
                <span class="detail-value">${daysLeft}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Activation Date</span>
                <span class="detail-value">${formatDate(lic.activation_date)}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Expiry Date</span>
                <span class="detail-value">${formatDate(lic.expiry_date)}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Regenerations</span>
                <span class="detail-value">${lic.regeneration_count || 0} / ${lic.regeneration_limit || 3}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Created</span>
                <span class="detail-value">${formatDate(lic.created_at)}</span>
            </div>
            <div class="modal-actions">
                <button class="btn-secondary" onclick="closeModal()">Close</button>
            </div>
        `;
        dom.modalOverlay.classList.remove("hidden");
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function revokeLicense(licenseKey) {
    dom.modalContent.innerHTML = `
        <h2>⛔ Revoke License</h2>
        <p style="color: var(--text-secondary); margin-bottom: 16px;">
            Are you sure you want to revoke this license key?
        </p>
        <div class="confirm-text">
            This action cannot be undone. The user will no longer be able to
            validate or activate this license.
        </div>
        <div style="margin: 16px 0">
            <label style="font-size: 0.875rem; font-weight: 500; display: block; margin-bottom: 4px;">
                Reason for revocation (required):
            </label>
            <input type="text" id="revoke-reason" placeholder="e.g. fraud, refund, policy violation"
                   style="width: 100%; padding: 8px 12px; border: 1px solid var(--border);
                          border-radius: var(--radius); font-size: 0.875rem;" />
        </div>
        <div class="modal-actions">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-danger" id="confirm-revoke-btn">Confirm Revoke</button>
        </div>
    `;
    dom.modalOverlay.classList.remove("hidden");

    document.getElementById("confirm-revoke-btn").addEventListener("click", async () => {
        const reason = document.getElementById("revoke-reason").value.trim();
        if (!reason) {
            showToast("Please provide a reason for revocation", "error");
            return;
        }
        try {
            await apiPost("/api/v1/licenses/revoke", {
                license_key: licenseKey,
                reason: reason,
            });
            showToast("License revoked successfully");
            closeModal();
            await loadLicenses();
        } catch (err) {
            showToast(err.message, "error");
        }
    });
}

async function unbindDevice(licenseKey) {
    dom.modalContent.innerHTML = `
        <h2>🔓 Unbind Device</h2>
        <p style="color: var(--text-secondary); margin-bottom: 16px;">
            Reset the device binding on this license. The user will be able to
            activate the license on a new device without losing remaining time.
        </p>
        <div style="margin: 16px 0">
            <label style="font-size: 0.875rem; font-weight: 500; display: block; margin-bottom: 4px;">
                Reason for unbinding (required):
            </label>
            <input type="text" id="unbind-reason" placeholder="e.g. user device change, lost phone"
                   style="width: 100%; padding: 8px 12px; border: 1px solid var(--border);
                          border-radius: var(--radius); font-size: 0.875rem;" />
        </div>
        <div class="modal-actions">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-success" id="confirm-unbind-btn">Confirm Unbind</button>
        </div>
    `;
    dom.modalOverlay.classList.remove("hidden");

    document.getElementById("confirm-unbind-btn").addEventListener("click", async () => {
        const reason = document.getElementById("unbind-reason").value.trim();
        if (!reason) {
            showToast("Please provide a reason for unbinding", "error");
            return;
        }
        try {
            await apiPost("/api/v1/licenses/unbind", {
                license_key: licenseKey,
                reason: reason,
            });
            showToast("Device unbound successfully");
            closeModal();
            await loadLicenses();
        } catch (err) {
            showToast(err.message, "error");
        }
    });
}

function closeModal() {
    dom.modalOverlay.classList.add("hidden");
}

// ── Event wiring ─────────────────────────────────────────────────────────

// Auth
dom.authSubmit.addEventListener("click", async () => {
    const key = dom.apiKeyInput.value.trim();
    if (!key) {
        dom.authError.textContent = "Please enter an API key";
        return;
    }

    state.apiKey = key;
    try {
        await apiGet("/api/v1/licenses?limit=1");
        saveKey(key);
        showApp();
        dom.authError.textContent = "";
        await initializeApp();
    } catch (err) {
        dom.authError.textContent = err.message;
        state.apiKey = "";
        clearKey();
    }
});

dom.apiKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") dom.authSubmit.click();
});

dom.logoutBtn.addEventListener("click", () => {
    clearKey();
    showAuthGate();
});

// Search/filter
dom.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    applyFilters();
});

dom.statusFilter.addEventListener("change", (e) => {
    state.statusFilter = e.target.value;
    state.currentPage = 1;
    loadLicenses();
});

dom.refreshBtn.addEventListener("click", () => {
    loadLicenses();
});

// Pagination
dom.prevPage.addEventListener("click", () => {
    if (state.currentPage > 1) {
        state.currentPage--;
        loadLicenses();
    }
});

dom.nextPage.addEventListener("click", () => {
    state.currentPage++;
    loadLicenses();
});

// Modal close on overlay click
dom.modalOverlay.addEventListener("click", (e) => {
    if (e.target === dom.modalOverlay) closeModal();
});

// Keyboard: Escape to close modal
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

// ── Tab switching ────────────────────────────────────────────────────────

function switchTab(tabName) {
    // Update tab button styles
    document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.classList.toggle("tab-active", btn.dataset.tab === tabName);
    });

    // Toggle visibility
    const licensesSection = document.querySelector(".table-section");
    const actionsBar = document.querySelector(".actions-bar");
    const analyticsDashboard = dom.analyticsDashboard;

    if (tabName === "analytics") {
        licensesSection.classList.add("hidden");
        actionsBar.classList.add("hidden");
        analyticsDashboard.classList.remove("hidden");
        loadAnalytics();
    } else {
        licensesSection.classList.remove("hidden");
        actionsBar.classList.remove("hidden");
        analyticsDashboard.classList.add("hidden");
    }
}

// Tab bar event delegation
dom.tabBar.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (btn) switchTab(btn.dataset.tab);
});

// ── Analytics dashboard ──────────────────────────────────────────────────

async function loadAnalytics() {
    try {
        const data = await apiGet("/api/v1/admin/analytics");

        // Expiry distribution
        const expiryBuckets = data.expiry_distribution || {};
        const expiryHtml = Object.entries(expiryBuckets).map(([label, count]) => {
            const pct = data.total_licenses > 0
                ? ((count / data.total_licenses) * 100).toFixed(1)
                : "0.0";
            return `
                <div class="stat-card">
                    <span class="stat-value">${count}</span>
                    <span class="stat-label">${escapeHtml(label)}</span>
                    <span class="stat-sub-label">${pct}% of total</span>
                </div>
            `;
        }).join("");
        dom.expiryGrid.innerHTML = expiryHtml ||
            '<div class="stat-card"><span class="stat-value">0</span><span class="stat-label">No data</span></div>';

        // Tier distribution
        const tierBuckets = data.tier_distribution || {};
        const tierHtml = Object.entries(tierBuckets).map(([tier, count]) => {
            const pct = data.total_licenses > 0
                ? ((count / data.total_licenses) * 100).toFixed(1)
                : "0.0";
            return `
                <div class="stat-card">
                    <span class="stat-value">${count}</span>
                    <span class="stat-label">${escapeHtml(tier)}</span>
                    <span class="stat-sub-label">${pct}% of total</span>
                </div>
            `;
        }).join("");
        dom.tierGrid.innerHTML = tierHtml ||
            '<div class="stat-card"><span class="stat-value">0</span><span class="stat-label">No data</span></div>';

        dom.connectionStatus.className = "status-badge status-ok";
        dom.connectionStatus.textContent = "Connected";
    } catch (err) {
        dom.expiryGrid.innerHTML =
            `<div class="stat-card"><span class="stat-value">⚠️</span><span class="stat-label">${escapeHtml(err.message)}</span></div>`;
        dom.tierGrid.innerHTML = "";
        dom.connectionStatus.className = "status-badge status-error";
        dom.connectionStatus.textContent = "Error";
    }
}

// ── Client-side filtering ────────────────────────────────────────────────


function applyFilters() {
    if (!state.searchQuery) {
        renderTable();
        return;
    }

    const filtered = state.licenses.filter((lic) => {
        const q = state.searchQuery;
        return (
            (lic.license_key && lic.license_key.toLowerCase().includes(q)) ||
            (lic.device_name && lic.device_name.toLowerCase().includes(q)) ||
            (lic.product_tier && lic.product_tier.toLowerCase().includes(q)) ||
            (lic.status && lic.status.toLowerCase().includes(q))
        );
    });

    if (filtered.length === 0) {
        dom.tableBody.innerHTML =
            '<tr><td colspan="8" class="loading-cell">No matching licenses found</td></tr>';
        return;
    }

    const originalLicenses = state.licenses;
    state.licenses = filtered;
    renderTable();
    state.licenses = originalLicenses;
}

// ── Initialization ───────────────────────────────────────────────────────

async function initializeApp() {
    state.currentPage = 1;
    state.searchQuery = "";
    state.statusFilter = "";
    dom.searchInput.value = "";
    dom.statusFilter.value = "";
    await loadLicenses();
}

// Auto-login with saved key
if (checkSavedKey()) {
    showApp();
    initializeApp().catch((err) => {
        console.error("Auto-login failed:", err);
        clearKey();
        showAuthGate();
    });
} else {
    showAuthGate();
}
