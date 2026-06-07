/**
 * User Rules UI — Settings page panel for viewing and removing
 * "Always Allow" / "Always Block" domains.
 *
 * S10-T6: Manage user rules in Settings
 *
 * Features:
 * - Loads all user rules from storage
 * - Displays in a sortable table with domain, action, and created date
 * - "Remove" button per rule
 * - "Clear All" button for bulk removal
 * - Keyboard navigable with visible focus states
 */

import {
  getUserRules,
  removeUserRule,
  clearUserRules,
} from '../storage/user-rules';
import type { UserRule } from '../storage/user-rules';

// ── Constants ──────────────────────────────────────────────────────────────

const STYLES = `
  .user-rules-panel {
    padding: 0.5rem 0;
  }

  .user-rules-panel__empty {
    color: #4b5563;
    font-size: 0.9rem;
    padding: 1rem 0;
    text-align: center;
  }

  .user-rules-panel__table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 0.5rem;
    font-size: 0.9rem;
  }

  .user-rules-panel__table th {
    text-align: left;
    padding: 0.5rem 0.75rem;
    border-bottom: 2px solid #e5e7eb;
    font-weight: 600;
    color: #1a1a2e;
  }

  .user-rules-panel__table td {
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid #f3f4f6;
    vertical-align: middle;
  }

  .user-rules-panel__action-badge {
    display: inline-block;
    padding: 0.15rem 0.5rem;
    border-radius: 4px;
    font-size: 0.78rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .user-rules-panel__action-badge--allow {
    background: #e6f4ea;
    color: #1f7a4d;
  }

  .user-rules-panel__action-badge--block {
    background: #fce8e6;
    color: #b42318;
  }

  .user-rules-panel__remove-btn {
    padding: 0.3rem 0.75rem;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    background: #fff;
    color: #374151;
    font-size: 0.8rem;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
  }

  .user-rules-panel__remove-btn:hover {
    background: #f3f4f6;
    border-color: #9ca3af;
  }

  .user-rules-panel__remove-btn:focus-visible {
    outline: 3px solid #2563eb;
    outline-offset: 2px;
  }

  .user-rules-panel__toolbar {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid #e5e7eb;
  }

  .user-rules-panel__clear-btn {
    padding: 0.4rem 1rem;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    background: #fff;
    color: #991b1b;
    font-size: 0.85rem;
    cursor: pointer;
    transition: background 0.15s;
  }

  .user-rules-panel__clear-btn:hover {
    background: #fef2f2;
    border-color: #b42318;
  }

  .user-rules-panel__clear-btn:focus-visible {
    outline: 3px solid #2563eb;
    outline-offset: 2px;
  }

  .user-rules-panel__clear-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .user-rules-panel__status {
    font-size: 0.85rem;
    color: #4b5563;
    margin-top: 0.5rem;
  }

  .user-rules-panel__status--error {
    color: #b42318;
  }
`;

// ── UI Builder ─────────────────────────────────────────────────────────────

/**
 * Build and mount the user rules management panel.
 *
 * Creates a collapsible section in the settings page that lists all
 * user-defined allow/block rules and provides removal controls.
 *
 * @param container - The parent element to mount into.
 */
export async function mountUserRulesPanel(container: HTMLElement): Promise<void> {
  // Inject styles
  const styleId = 'user-rules-panel-styles';
  if (!document.getElementById(styleId)) {
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.textContent = STYLES;
    document.head.appendChild(styleEl);
  }

  // Create the panel structure
  const panel = document.createElement('div');
  panel.className = 'user-rules-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'User-defined allow and block rules');

  // Status message area
  const statusEl = document.createElement('p');
  statusEl.className = 'user-rules-panel__status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  panel.appendChild(statusEl);

  // Load and render rules
  await renderRules(panel, statusEl);

  container.appendChild(panel);
}

/**
 * Load user rules from storage and render the table.
 *
 * @param panel - The panel element to render into.
 * @param statusEl - Status element for messages.
 */
async function renderRules(
  panel: HTMLElement,
  statusEl: HTMLElement,
): Promise<void> {
  // Remove existing table/toolbar if re-rendering
  const existingTable = panel.querySelector('.user-rules-panel__table');
  if (existingTable) existingTable.remove();
  const existingToolbar = panel.querySelector('.user-rules-panel__toolbar');
  if (existingToolbar) existingToolbar.remove();

  try {
    const rules = await getUserRules();

    if (rules.length === 0) {
      // Empty state
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'user-rules-panel__empty';
      emptyMsg.textContent = 'No user-defined rules yet. Allow or block a domain from the warning page or popup scanner to see it here.';
      panel.appendChild(emptyMsg);
      return;
    }

    // Build search bar
    const searchWrapper = document.createElement('div');
    searchWrapper.className = 'settings-search-wrapper';
    
    const searchIcon = document.createElement('span');
    searchIcon.className = 'settings-search-icon';
    searchIcon.textContent = '🔍';
    
    const searchInput = document.createElement('input');
    searchInput.className = 'settings-search-input';
    searchInput.type = 'text';
    searchInput.placeholder = 'Search user rules by domain...';
    
    searchInput.addEventListener('input', (e) => {
      const query = (e.target as HTMLInputElement).value.toLowerCase();
      const tbodyEl = panel.querySelector('tbody');
      if (tbodyEl) {
        const rows = tbodyEl.querySelectorAll('tr');
        rows.forEach((row) => {
          const domain = row.querySelector('td')?.textContent?.toLowerCase() ?? '';
          if (domain.includes(query)) {
            row.style.display = '';
          } else {
            row.style.display = 'none';
          }
        });
      }
    });
    
    searchWrapper.appendChild(searchIcon);
    searchWrapper.appendChild(searchInput);
    panel.appendChild(searchWrapper);

    // Build table
    const table = document.createElement('table');
    table.className = 'user-rules-panel__table';
    table.setAttribute('aria-label', 'User rules list');

    // Header
    const thead = document.createElement('thead');
    thead.innerHTML = `
      <tr>
        <th scope="col">Domain</th>
        <th scope="col">Action</th>
        <th scope="col">Created</th>
        <th scope="col">Remove</th>
      </tr>
    `;
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    for (const rule of rules) {
      const row = document.createElement('tr');

      // Domain
      const domainCell = document.createElement('td');
      domainCell.textContent = rule.domain;

      // Action badge
      const actionCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `user-rules-panel__action-badge user-rules-panel__action-badge--${rule.action}`;
      badge.textContent = rule.action === 'allow' ? 'Allow' : 'Block';
      actionCell.appendChild(badge);

      // Created date
      const dateCell = document.createElement('td');
      try {
        const date = new Date(rule.createdAt);
        dateCell.textContent = date.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      } catch {
        dateCell.textContent = rule.createdAt;
      }

      // Remove button
      const actionCellRemove = document.createElement('td');
      const removeBtn = document.createElement('button');
      removeBtn.className = 'user-rules-panel__remove-btn';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove ${rule.action} rule for ${rule.domain}`);
      removeBtn.addEventListener('click', () => {
        handleRemoveRule(rule, panel, statusEl);
      });
      actionCellRemove.appendChild(removeBtn);

      row.appendChild(domainCell);
      row.appendChild(actionCell);
      row.appendChild(dateCell);
      row.appendChild(actionCellRemove);
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    panel.appendChild(table);

    // Toolbar with "Clear All" button
    const toolbar = document.createElement('div');
    toolbar.className = 'user-rules-panel__toolbar';

    const clearBtn = document.createElement('button');
    clearBtn.className = 'user-rules-panel__clear-btn';
    clearBtn.textContent = 'Clear All Rules';
    clearBtn.setAttribute('aria-label', 'Remove all user-defined allow and block rules');
    clearBtn.addEventListener('click', () => {
      handleClearAll(panel, statusEl);
    });
    toolbar.appendChild(clearBtn);

    panel.appendChild(toolbar);
  } catch (err) {
    statusEl.textContent = 'Failed to load user rules.';
    statusEl.className = 'user-rules-panel__status user-rules-panel__status--error';
    console.error('[PhishGuard] Failed to load user rules:', err);
  }
}

/**
 * Handle removing a single user rule.
 *
 * @param rule - The rule to remove.
 * @param panel - The panel to re-render.
 * @param statusEl - Status element for feedback.
 */
async function handleRemoveRule(
  rule: UserRule,
  panel: HTMLElement,
  statusEl: HTMLElement,
): Promise<void> {
  try {
    await removeUserRule(rule.domain);
    statusEl.textContent = `Removed ${rule.action} rule for ${rule.domain}.`;
    statusEl.className = 'user-rules-panel__status';
    // Re-render the rules list
    await renderRules(panel, statusEl);
  } catch (err) {
    statusEl.textContent = `Failed to remove rule for ${rule.domain}.`;
    statusEl.className = 'user-rules-panel__status user-rules-panel__status--error';
    console.error('[PhishGuard] Failed to remove user rule:', err);
  }
}

/**
 * Handle clearing all user rules.
 *
 * @param panel - The panel to re-render.
 * @param statusEl - Status element for feedback.
 */
async function handleClearAll(
  panel: HTMLElement,
  statusEl: HTMLElement,
): Promise<void> {
  try {
    await clearUserRules();
    statusEl.textContent = 'All user rules cleared.';
    statusEl.className = 'user-rules-panel__status';
    await renderRules(panel, statusEl);
  } catch (err) {
    statusEl.textContent = 'Failed to clear user rules.';
    statusEl.className = 'user-rules-panel__status user-rules-panel__status--error';
    console.error('[PhishGuard] Failed to clear user rules:', err);
  }
}
