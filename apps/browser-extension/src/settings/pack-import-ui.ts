/**
 * Pack import/activation UI for the settings page (S9-T6).
 *
 * Dev-only settings section that allows importing and activating
 * signed `.signed.pack` files for local testing.
 *
 * Features:
 * - "Import Rule Pack" button opens a system file picker for `.signed.pack` files
 * - Displays pack metadata (name/pack_id, version, author, created_at, type)
 *   before activation
 * - "Activate" button triggers pack verification via the background service worker
 *   which delegates to the WASM-backed pack-verifier
 * - Shows success/failure message with detailed verification step outcomes
 *
 * # Privacy
 *
 * - Pack files are read locally via the File API — no upload.
 * - Pack JSON content is sent to the background service worker only,
 *   which verifies it locally using SubtleCrypto (Ed25519).
 * - No pack data leaves the browser.
 *
 * # Security
 *
 * - Packs must pass Ed25519 signature verification before activation.
 * - The verification public key is bundled with the extension.
 * - Unverified packs are rejected with a detailed report.
 *
 * # Accessibility (S9-T7)
 *
 * - All interactive buttons have aria-labels
 * - Result messages use role="alert" and aria-live="polite"
 * - Loading indicator uses aria-live="polite"
 * - Screen reader announcements are made for state changes
 * - Focus moves to the result container after verification
 */
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import { announce } from '../shared/a11y-utils';
import type {
  PackImportRequest,
  PackImportResponse,
} from '../shared/messages';

// ── State ──────────────────────────────────────────────────────────────────

interface PackImportState {
  /** The raw JSON string of the selected pack file. */
  rawJson: string | null;
  /** The file name for display purposes. */
  fileName: string | null;
  /** Pack metadata after successful verification (null before verification). */
  metadata: {
    pack_id: string;
    author: string;
    version: string;
    pack_type: string;
    created_at: string;
    description: string | null;
    source: string;
  } | null;
  /** Whether verification/activation is in progress. */
  loading: boolean;
  /** Result message to display to the user. */
  resultMessage: string | null;
  /** Whether the result is a success or error. */
  resultType: 'success' | 'error' | null;
  /** Detailed verification step outcomes. */
  verificationSteps: ReadonlyArray<{
    check: string;
    passed: boolean;
    detail: string | null;
  }> | null;
}

let state: PackImportState = {
  rawJson: null,
  fileName: null,
  metadata: null,
  loading: false,
  resultMessage: null,
  resultType: null,
  verificationSteps: null,
};

// ── DOM Helpers ────────────────────────────────────────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (HTMLElement | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    element.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') {
      element.appendChild(document.createTextNode(child));
    } else {
      element.appendChild(child);
    }
  }
  return element;
}

function div(className: string, ...children: (HTMLElement | string)[]): HTMLDivElement {
  return el('div', { class: className }, ...children);
}

// ── Main Build Function ────────────────────────────────────────────────────

/**
 * Build and mount the pack import/activation UI section.
 * Called once when the settings page loads.
 */
export async function buildPackImportSection(): Promise<HTMLElement> {
  const section = document.createElement('div');
  section.className = 'settings-section pack-import-section';
  section.id = 'pack-import-section';
  section.setAttribute('role', 'region');
  section.setAttribute('aria-label', 'Rule pack import section');

  // ── Section header ─────────────────────────────────────────────
  const header = el('h2', { class: 'pack-import__heading' }, 'Import Rule Pack');
  section.appendChild(header);

  const subtitle = el('p', { class: 'pack-import__subtitle' },
    'Import and activate signed rule pack files (.signed.pack) for local testing. ' +
    'This is a development feature — packs are verified using Ed25519 signatures ' +
    'before activation.',
  );
  section.appendChild(subtitle);

  // ── Dev-only badge ─────────────────────────────────────────────
  const devBadge = el('span', { class: 'pack-import__dev-badge' }, 'DEV ONLY');
  section.appendChild(devBadge);

  // ── File picker row ────────────────────────────────────────────
  const fileRow = div('pack-import__file-row');
  const fileInput = el('input', {
    type: 'file',
    class: 'pack-import__file-input',
    accept: '.signed.pack,.pack,.json',
    'aria-label': 'Select a signed pack file to import',
  }) as HTMLInputElement;

  const importBtn = el('button', {
    class: 'pack-import__btn pack-import__btn--primary',
    'aria-label': 'Import Rule Pack',
  }, '📦 Import Rule Pack') as HTMLButtonElement;

  // Hidden file input triggered by the import button
  importBtn.addEventListener('click', () => {
    fileInput.click();
  });

  fileRow.appendChild(importBtn);
  fileRow.appendChild(fileInput);
  section.appendChild(fileRow);

  // ── File info display (shown after file selection) ─────────────
  const fileInfoContainer = div('pack-import__file-info');
  fileInfoContainer.id = 'pack-import-file-info';
  fileInfoContainer.style.display = 'none';
  section.appendChild(fileInfoContainer);

  // ── Metadata preview (shown after successful verification) ─────
  const metadataContainer = div('pack-import__metadata');
  metadataContainer.id = 'pack-import-metadata';
  metadataContainer.style.display = 'none';
  section.appendChild(metadataContainer);

  // ── Activate button (shown after metadata preview) ─────────────
  const activateRow = div('pack-import__activate-row');
  activateRow.id = 'pack-import-activate-row';
  activateRow.style.display = 'none';

  const activateBtn = el('button', {
    class: 'pack-import__btn pack-import__btn--activate',
    'aria-label': 'Activate Rule Pack',
  }, '✔ Activate Pack') as HTMLButtonElement;
  activateRow.appendChild(activateBtn);
  section.appendChild(activateRow);

  // ── Result message container ───────────────────────────────────
  const resultContainer = div('pack-import__result');
  resultContainer.id = 'pack-import-result';
  resultContainer.style.display = 'none';
  resultContainer.setAttribute('role', 'alert');
  resultContainer.setAttribute('aria-live', 'polite');
  section.appendChild(resultContainer);

  // ── Verification steps detail (shown after activation) ─────────
  const stepsContainer = div('pack-import__steps');
  stepsContainer.id = 'pack-import-steps';
  stepsContainer.style.display = 'none';
  section.appendChild(stepsContainer);

  // ── Loading indicator ──────────────────────────────────────────
  const loadingContainer = div('pack-import__loading');
  loadingContainer.id = 'pack-import-loading';
  loadingContainer.style.display = 'none';
  loadingContainer.textContent = 'Verifying pack…';
  loadingContainer.setAttribute('aria-live', 'polite');
  section.appendChild(loadingContainer);

  // ── Event Handlers ─────────────────────────────────────────

  // File picker change handler
  fileInput.addEventListener('change', async (event: Event) => {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;

    handleFileSelected(file, section);
  });

  // Activate button handler
  activateBtn.addEventListener('click', async () => {
    await handleActivate(section);
  });

  return section;
}

// ── File Selection Handler ─────────────────────────────────────────────────

async function handleFileSelected(file: File, section: HTMLElement): Promise<void> {
  // Reset previous state
  resetState();

  // Validate file extension
  const fileName = file.name;
  if (!fileName.endsWith('.signed.pack') && !fileName.endsWith('.pack') && !fileName.endsWith('.json')) {
    showResult(section, 'error', `Invalid file format. Please select a .signed.pack file. Selected: "${fileName}"`, null);
    return;
  }

  // Validate file size (max 10MB for dev packs)
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
  if (file.size > MAX_FILE_SIZE) {
    showResult(section, 'error',
      `File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum allowed is 10 MB.`, null);
    return;
  }

  // Check for empty file
  if (file.size === 0) {
    showResult(section, 'error', 'Selected file is empty.', null);
    return;
  }

  try {
    // Read the file content
    const rawJson = await readFileAsText(file);

    // Validate that it's valid JSON
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      showResult(section, 'error',
        `File "${fileName}" is not valid JSON. Ensure the file is a properly formatted signed pack.`, null);
      return;
    }

    // Check that the pack has a manifest field (basic structural validation)
    if (!parsed.manifest || typeof parsed.manifest !== 'object') {
      showResult(section, 'error',
        `File "${fileName}" is missing the required "manifest" field. This does not appear to be a valid signed pack.`, null);
      return;
    }

    // Store the parsed data and show file info
    state.rawJson = rawJson;
    state.fileName = fileName;

    // Show file info
    showFileInfo(section, fileName, file.size, parsed);

  // Show loading while we verify
    showLoading(section, true);
    announce('Verifying pack...', 'polite');
    hideResult(section);
    hideMetadata(section);
    hideActivateRow(section);
    hideSteps(section);

    // Send to background for verification
    try {
      const response = await sendImportRequest(rawJson, fileName);
      state.loading = false;
      showLoading(section, false);

      if (response.success && response.packMetadata) {
        // Store metadata and show it
        state.metadata = {
          pack_id: response.packMetadata.pack_id,
          author: response.packMetadata.author,
          version: response.packMetadata.version,
          pack_type: response.packMetadata.pack_type,
          created_at: response.packMetadata.created_at,
          description: response.packMetadata.description,
          source: response.packMetadata.source,
        };
        state.verificationSteps = response.verificationSteps;

        showMetadata(section, state.metadata);
        showActivateRow(section);
        showResult(section, 'success',
          'Pack verification passed! Review the details below and click "Activate Pack" to activate.', null);
        announce('Pack verification passed. You can now activate the pack.', 'assertive');
      } else {
        // Verification failed
        state.verificationSteps = response.verificationSteps;
        showSteps(section, response.verificationSteps);
        showResult(section, 'error',
          response.error ?? 'Pack verification failed. The pack may be tampered or unsigned.', response.verificationSteps);
        announce(`Pack verification failed: ${response.error ?? 'Pack may be tampered or unsigned.'}`, 'assertive');
      }
    } catch (err) {
      state.loading = false;
      showLoading(section, false);
      const msg = err instanceof Error ? err.message : 'Failed to verify pack';
      showResult(section, 'error', `Verification error: ${msg}`, null);
      announce(`Verification error: ${msg}`, 'assertive');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to read file';
    showResult(section, 'error', msg, null);
  }
}

// ── Activation Handler ─────────────────────────────────────────────────────

async function handleActivate(section: HTMLElement): Promise<void> {
  if (!state.rawJson || !state.metadata) {
    showResult(section, 'error', 'No verified pack to activate. Please import a pack file first.', null);
    return;
  }

  // Disable activate button and show loading
  const activateBtn = section.querySelector('.pack-import__btn--activate') as HTMLButtonElement;
  if (activateBtn) {
    activateBtn.disabled = true;
    activateBtn.textContent = 'Activating…';
  }

  showLoading(section, true);
  hideResult(section);

  try {
    // Send the import request again to activate (verification already passed,
    // this stores and activates the pack)
    const response = await sendImportRequest(state.rawJson, state.fileName ?? 'manual-import');

    if (response.success) {
      showResult(section, 'success',
        `Pack "${response.packMetadata?.pack_id ?? state.metadata.pack_id}" v${response.packMetadata?.version ?? state.metadata.version} ` +
        `activated successfully. The rule pack is now active.`, null);
      // Show verification steps as passed
      if (response.verificationSteps && response.verificationSteps.length > 0) {
        showSteps(section, response.verificationSteps);
      }
      hideActivateRow(section);
      hideMetadata(section);
    } else {
      // Activation failed on the second attempt (shouldn't happen if first passed,
      // but handle gracefully)
      showResult(section, 'error',
        response.error ?? 'Activation failed. Please try importing the pack again.', response.verificationSteps);
      // Re-enable activate button
      if (activateBtn) {
        activateBtn.disabled = false;
        activateBtn.textContent = '✔ Activate Pack';
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Activation failed';
    showResult(section, 'error', msg, null);
    if (activateBtn) {
      activateBtn.disabled = false;
      activateBtn.textContent = '✔ Activate Pack';
    }
  } finally {
    showLoading(section, false);
  }
}

// ── Communication with Background ─────────────────────────────────────────

async function sendImportRequest(
  rawJson: string,
  source: string,
): Promise<PackImportResponse> {
  return new Promise<PackImportResponse>((resolve, reject) => {
    const message: PackImportRequest = {
      type: SCAN_MESSAGE_TYPES.PACK_IMPORT,
      version: '1.0',
      rawJson,
      source,
    };

    chrome.runtime.sendMessage(message, (response: unknown) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response as PackImportResponse);
      }
    });
  });
}

// ── File Reading ───────────────────────────────────────────────────────────

function readFileAsText(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error(`Failed to read file "${file.name}": ${reader.error?.message ?? 'Unknown error'}`));
    };
    reader.readAsText(file);
  });
}

// ── State Management ───────────────────────────────────────────────────────

function resetState(): void {
  state.rawJson = null;
  state.fileName = null;
  state.metadata = null;
  state.loading = false;
  state.resultMessage = null;
  state.resultType = null;
  state.verificationSteps = null;
}

// ── DOM Rendering Helpers ──────────────────────────────────────────────────

function showFileInfo(section: HTMLElement, fileName: string, fileSize: number, parsed: Record<string, unknown>): void {
  const container = section.querySelector('#pack-import-file-info') as HTMLElement;
  if (!container) return;

  container.style.display = 'block';
  container.innerHTML = '';

  const manifest = parsed.manifest as Record<string, unknown> | undefined;
  const packType = manifest?.pack_type as string | undefined;
  const packAuthor = manifest?.author as string | undefined;

  container.appendChild(el('h3', { class: 'pack-import__info-heading' }, 'Selected File'));
  container.appendChild(createInfoRow('File', fileName));
  container.appendChild(createInfoRow('Size', formatFileSize(fileSize)));

  if (packType) {
    container.appendChild(createInfoRow('Type', packType));
  }
  if (packAuthor) {
    container.appendChild(createInfoRow('Author (from manifest)', packAuthor));
  }
}

function createInfoRow(label: string, value: string): HTMLElement {
  const row = div('pack-import__info-row');
  row.appendChild(el('span', { class: 'pack-import__info-label' }, label));
  row.appendChild(el('span', { class: 'pack-import__info-value' }, value));
  return row;
}

function showMetadata(section: HTMLElement, metadata: NonNullable<PackImportState['metadata']>): void {
  const container = section.querySelector('#pack-import-metadata') as HTMLElement;
  if (!container) return;

  container.style.display = 'block';
  container.innerHTML = '';

  container.appendChild(el('h3', { class: 'pack-import__metadata-heading' }, 'Pack Metadata'));

  const table = el('table', { class: 'pack-import__metadata-table' });
  const tbody = document.createElement('tbody');

  // Pack ID
  const idRow = document.createElement('tr');
  idRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Pack ID'));
  idRow.appendChild(el('td', { class: 'pack-import__metadata-value' }, metadata.pack_id));
  tbody.appendChild(idRow);

  // Author
  const authorRow = document.createElement('tr');
  authorRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Author'));
  authorRow.appendChild(el('td', { class: 'pack-import__metadata-value' }, metadata.author));
  tbody.appendChild(authorRow);

  // Version
  const versionRow = document.createElement('tr');
  versionRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Version'));
  versionRow.appendChild(el('td', { class: 'pack-import__metadata-value pack-import__metadata-value--mono' }, metadata.version));
  tbody.appendChild(versionRow);

  // Type
  const typeRow = document.createElement('tr');
  typeRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Type'));
  typeRow.appendChild(el('td', { class: 'pack-import__metadata-value' }, formatPackType(metadata.pack_type)));
  tbody.appendChild(typeRow);

  // Created At
  const dateRow = document.createElement('tr');
  dateRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Created'));
  dateRow.appendChild(el('td', { class: 'pack-import__metadata-value' }, formatDate(metadata.created_at)));
  tbody.appendChild(dateRow);

  // Description (if present)
  if (metadata.description) {
    const descRow = document.createElement('tr');
    descRow.appendChild(el('td', { class: 'pack-import__metadata-label' }, 'Description'));
    descRow.appendChild(el('td', { class: 'pack-import__metadata-value' }, metadata.description));
    tbody.appendChild(descRow);
  }

  table.appendChild(tbody);
  container.appendChild(table);
}

function showActivateRow(section: HTMLElement): void {
  const row = section.querySelector('#pack-import-activate-row') as HTMLElement;
  if (!row) return;
  row.style.display = 'flex';
}

function hideMetadata(section: HTMLElement): void {
  const container = section.querySelector('#pack-import-metadata') as HTMLElement;
  if (container) container.style.display = 'none';
}

function hideActivateRow(section: HTMLElement): void {
  const row = section.querySelector('#pack-import-activate-row') as HTMLElement;
  if (row) row.style.display = 'none';
}

function showLoading(section: HTMLElement, show: boolean): void {
  const container = section.querySelector('#pack-import-loading') as HTMLElement;
  if (!container) return;
  container.style.display = show ? 'block' : 'none';
}

function hideResult(section: HTMLElement): void {
  const container = section.querySelector('#pack-import-result') as HTMLElement;
  if (container) container.style.display = 'none';
}

function hideSteps(section: HTMLElement): void {
  const container = section.querySelector('#pack-import-steps') as HTMLElement;
  if (container) container.style.display = 'none';
}

function showResult(
  section: HTMLElement,
  type: 'success' | 'error',
  message: string,
  steps: ReadonlyArray<{ check: string; passed: boolean; detail: string | null }> | null,
): void {
  const container = section.querySelector('#pack-import-result') as HTMLElement;
  if (!container) return;

  container.style.display = 'block';
  container.className = `pack-import__result pack-import__result--${type}`;

  // Icon
  const icon = type === 'success' ? '✔' : '✘';
  container.innerHTML = `<span class="pack-import__result-icon">${icon}</span> ${escapeHtml(message)}`;

  state.resultMessage = message;
  state.resultType = type;

  // Show steps if provided
  if (steps && steps.length > 0) {
    showSteps(section, steps);
  } else if (type === 'error' && steps) {
    showSteps(section, steps);
  }
}

function showSteps(
  section: HTMLElement,
  steps: ReadonlyArray<{ check: string; passed: boolean; detail: string | null }>,
): void {
  const container = section.querySelector('#pack-import-steps') as HTMLElement;
  if (!container) return;

  container.style.display = 'block';
  container.innerHTML = '';

  container.appendChild(el('h3', { class: 'pack-import__steps-heading' }, 'Verification Steps'));

  const list = document.createElement('ul');
  list.className = 'pack-import__steps-list';

  for (const step of steps) {
    const item = document.createElement('li');
    item.className = `pack-import__step-item pack-import__step-item--${step.passed ? 'pass' : 'fail'}`;

    const icon = step.passed ? '✓' : '✗';
    const statusClass = step.passed ? 'pack-import__step-pass' : 'pack-import__step-fail';

    item.innerHTML = `
      <span class="${statusClass}">${icon}</span>
      <span class="pack-import__step-check">${escapeHtml(step.check)}</span>
      ${step.detail ? `<span class="pack-import__step-detail">${escapeHtml(step.detail)}</span>` : ''}
    `;

    list.appendChild(item);
  }

  container.appendChild(list);
}

// ── Utility Functions ──────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPackType(type: string): string {
  switch (type) {
    case 'rule': return 'Rule Pack';
    case 'model': return 'Model Pack';
    case 'policy': return 'Policy Pack';
    case 'localization': return 'Localization Pack';
    default: return type.charAt(0).toUpperCase() + type.slice(1) + ' Pack';
  }
}

function formatDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
