/**
 * Pack loader service for the browser extension.
 *
 * S7-T4: Load signed sample packs from extension storage
 *
 * Responsibilities:
 * - Load bundled packs from extension assets (via `fetch(chrome.runtime.getURL(...))`)
 * - Verify pack signatures using Ed25519 (SubtleCrypto via pack-verifier)
 * - Store verified packs in `chrome.storage.local`
 * - Load previously-stored packs on startup
 * - Expose active pack list to background service worker
 * - Provide `loadBundledPacks()` for first-run/update scenarios
 *
 * # Privacy
 *
 * - All pack data is stored locally — no external uploads.
 * - Pack URLs never leave the extension.
 *
 * # Security
 *
 * - Every pack is verified via the `verifyPack()` function before activation.
 * - Unverified pack data is stored but flagged — never used for scanning.
 * - The public verification key is hardcoded and bundled in the extension.
 */

import { verifyPack } from './pack-verifier';
import type {
  Pack,
  PackMetadata,
  PackLoadStatus,
  VerificationReport,
  SignedManifest,
} from './pack-types';
import {
  PACK_STORAGE_KEYS,
  BUNDLED_PACK_PUBLIC_KEY_HEX,
  BUNDLED_PACK_SOURCES,
} from './pack-types';

// ── Constants ──────────────────────────────────────────────────────────────

/** The storage key for the active registry (used in chrome.storage.local). */
const REGISTRY_KEY = PACK_STORAGE_KEYS.ACTIVE_PACKS_REGISTRY;

/** The storage key for the pack-load status. */
const STATUS_KEY = PACK_STORAGE_KEYS.PACK_STATUS;

// ── In-Memory State ───────────────────────────────────────────────────────

/** The current in-memory state of the pack loading subsystem. */
let packLoadState: PackLoadStatus = {
  loaded: false,
  activePackCount: 0,
  activePacks: [],
  error: null,
  lastLoadAttempt: null,
};

/** A mutex to prevent concurrent load operations. */
let loadInProgress = false;

/** Pending promises awaiting the current load operation. */
let pendingLoadResolve: ((status: PackLoadStatus) => void) | null = null;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Load all bundled packs from extension assets.
 *
 * This function:
 * 1. Fetches each bundled signed pack file via `chrome.runtime.getURL()`.
 * 2. Parses the JSON content to extract the manifest and raw data.
 * 3. Verifies the signature using the bundled public key.
 * 4. Stores verified packs in `chrome.storage.local`.
 * 5. Updates the in-memory registry of active packs.
 *
 * If packs have already been loaded and stored previously, this will
 * load from storage instead of re-fetching assets.
 *
 * @param forceReload - If true, re-fetch and re-verify all bundled packs
 *                      even if they are already in storage.
 * @returns The final pack load status after loading completes.
 */
export async function loadBundledPacks(
  forceReload: boolean = false,
): Promise<PackLoadStatus> {
  // Prevent concurrent loads
  if (loadInProgress && pendingLoadResolve) {
    return new Promise<PackLoadStatus>((resolve) => {
      pendingLoadResolve = resolve;
    });
  }

  if (loadInProgress) {
    return packLoadState;
  }

  loadInProgress = true;

  try {
    // Check if we already have stored packs
    const storedStatus = await loadStatusFromStorage();
    if (!forceReload && storedStatus?.loaded && storedStatus.activePackCount > 0) {
      packLoadState = storedStatus;
      loadInProgress = false;
      return packLoadState;
    }

    // Load from storage first to avoid duplicate processing
    const existingPacks = await loadActiveRegistryFromStorage();

    // Load each bundled pack
    const loadedPacks: PackMetadata[] = [];
    const errors: string[] = [];

    for (const sourcePath of BUNDLED_PACK_SOURCES) {
      try {
        // Check if this pack is already stored and verified
        const existingPack = existingPacks.find(
          (p) => p.pack_id && sourcePath.includes(p.pack_id),
        );
        if (existingPack && !forceReload) {
          loadedPacks.push(existingPack);
          continue;
        }

        // Fetch the pack asset from extension directory
        const packUrl = chrome.runtime.getURL(sourcePath);
        const response = await fetch(packUrl);

        if (!response.ok) {
          errors.push(`Failed to fetch pack '${sourcePath}': HTTP ${response.status}`);
          continue;
        }

        const rawText = await response.text();

        // Parse the pack JSON
        let packJson: Record<string, unknown>;
        try {
          packJson = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          errors.push(`Failed to parse pack JSON from '${sourcePath}'`);
          continue;
        }

        // Extract manifest
        const manifest = packJson.manifest as SignedManifest | undefined;
        if (!manifest) {
          errors.push(`Pack '${sourcePath}' is missing 'manifest' field`);
          continue;
        }

        // Verify the pack signature
        let verificationReport: VerificationReport;
        try {
          verificationReport = await verifyPack(
            manifest,
            BUNDLED_PACK_PUBLIC_KEY_HEX,
          );
        } catch (verifyErr) {
          errors.push(
            `Pack '${sourcePath}' verification threw: ${verifyErr instanceof Error ? verifyErr.message : String(verifyErr)}`,
          );
          continue;
        }

        // Build the Pack object
        const packId =
          (packJson.pack_id as string) ??
          `bundled-${manifest.pack_type}-${manifest.min_core_version}`;
        const packVersion = (packJson.version as string) ?? '0.1.0';
        const packDescription = packJson.description as string | undefined;

        const pack: Pack = {
          manifest,
          pack_id: packId,
          version: packVersion,
          pack_type: manifest.pack_type,
          description: packDescription,
          compatibility: manifest.compatibility,
          raw_data: rawText,
          verified: verificationReport.verified,
          source: 'bundled',
          loaded_at: new Date().toISOString(),
        };

        // Store pack in chrome.storage.local
        await chrome.storage.local.set({
          [`${PACK_STORAGE_KEYS.PACK_DATA_PREFIX}${packId}`]: pack,
        });

        // Add to loaded packs if verified
        if (pack.verified) {
          const metadata: PackMetadata = {
            pack_id: packId,
            pack_type: manifest.pack_type,
            version: packVersion,
            activation_date: new Date().toISOString(),
            author: manifest.author,
            description: packDescription,
          };
          loadedPacks.push(metadata);
        } else {
          errors.push(
            `Pack '${sourcePath}' (${packId}) failed verification — stored but not activated`,
          );
        }
      } catch (err) {
        errors.push(
          `Unexpected error loading pack '${sourcePath}': ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Update the active registry in storage
    await chrome.storage.local.set({
      [REGISTRY_KEY]: loadedPacks,
    });

    // Update in-memory state
    packLoadState = {
      loaded: true,
      activePackCount: loadedPacks.length,
      activePacks: loadedPacks,
      error: errors.length > 0 ? errors.join('; ') : null,
      lastLoadAttempt: new Date().toISOString(),
    };

    // Store the status
    await chrome.storage.local.set({
      [STATUS_KEY]: packLoadState,
    });
  } catch (err) {
    packLoadState = {
      loaded: false,
      activePackCount: 0,
      activePacks: [],
      error: `Pack loading failed: ${err instanceof Error ? err.message : String(err)}`,
      lastLoadAttempt: new Date().toISOString(),
    };
  } finally {
    loadInProgress = false;

    // Resolve any pending promise
    if (pendingLoadResolve) {
      pendingLoadResolve(packLoadState);
      pendingLoadResolve = null;
    }
  }

  return packLoadState;
}

/**
 * Get the current pack load status.
 *
 * @returns The current `PackLoadStatus` from the in-memory state.
 */
export function getPackLoadStatus(): PackLoadStatus {
  return { ...packLoadState };
}

/**
 * Get the list of active (verified) pack metadata.
 *
 * @returns An array of active `PackMetadata`.
 */
export function getActivePacks(): PackMetadata[] {
  return [...packLoadState.activePacks];
}

/**
 * Retrieve a specific pack by its ID from chrome.storage.local.
 *
 * @param packId - The unique pack identifier.
 * @returns The `Pack` object, or `null` if not found.
 */
export async function getPackById(packId: string): Promise<Pack | null> {
  const key = `${PACK_STORAGE_KEYS.PACK_DATA_PREFIX}${packId}`;
  const result = await chrome.storage.local.get(key);
  const pack = result[key] as Pack | undefined;
  return pack ?? null;
}

/**
 * Remove a pack from the active registry and storage.
 *
 * @param packId - The unique pack identifier to remove.
 */
export async function removePack(packId: string): Promise<void> {
  // Remove from storage
  const key = `${PACK_STORAGE_KEYS.PACK_DATA_PREFIX}${packId}`;
  await chrome.storage.local.remove(key);

  // Remove from active registry
  const updatedPacks = packLoadState.activePacks.filter(
    (p) => p.pack_id !== packId,
  );
  await chrome.storage.local.set({ [REGISTRY_KEY]: updatedPacks });

  // Update in-memory state
  packLoadState = {
    ...packLoadState,
    activePackCount: updatedPacks.length,
    activePacks: updatedPacks,
  };

  await chrome.storage.local.set({ [STATUS_KEY]: packLoadState });
}

/**
 * Clear all packs from storage and reset the in-memory state.
 */
export async function clearAllPacks(): Promise<void> {
  // Remove all pack data from storage
  const allKeys = Object.values(PACK_STORAGE_KEYS);
  const keysToRemove: string[] = [...allKeys];

  // Also remove any individual pack data keys
  for (const metadata of packLoadState.activePacks) {
    keysToRemove.push(`${PACK_STORAGE_KEYS.PACK_DATA_PREFIX}${metadata.pack_id}`);
  }

  await chrome.storage.local.remove(keysToRemove);

  // Reset in-memory state
  packLoadState = {
    loaded: false,
    activePackCount: 0,
    activePacks: [],
    error: null,
    lastLoadAttempt: null,
  };
}

/**
 * Manually verify and import a pack from a raw JSON string.
 *
 * This is used for importing packs during development or for
 * loading packs distributed outside the extension bundle.
 *
 * @param rawJson - The raw JSON string of the signed pack.
 * @param source - A human-readable source identifier.
 * @returns A `VerificationReport` and the imported `Pack` if successful.
 */
export async function importPackFromJson(
  rawJson: string,
  source: string = 'manual-import',
): Promise<{
  report: VerificationReport;
  pack: Pack | null;
}> {
  let packJson: Record<string, unknown>;
  try {
    packJson = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return {
      report: {
        verified: false,
        steps: [
          {
            check: 'json_parse',
            passed: false,
            detail: 'Failed to parse JSON',
          },
        ],
      },
      pack: null,
    };
  }

  const manifest = packJson.manifest as SignedManifest | undefined;
  if (!manifest) {
    return {
      report: {
        verified: false,
        steps: [
          {
            check: 'manifest_present',
            passed: false,
            detail: 'No manifest field found in pack JSON',
          },
        ],
      },
      pack: null,
    };
  }

  const report = await verifyPack(manifest, BUNDLED_PACK_PUBLIC_KEY_HEX);
  if (!report.verified) {
    return { report, pack: null };
  }

  const packId =
    (packJson.pack_id as string) ??
    `imported-${manifest.pack_type}-${Date.now()}`;
  const packVersion = (packJson.version as string) ?? '0.1.0';

  const pack: Pack = {
    manifest,
    pack_id: packId,
    version: packVersion,
    pack_type: manifest.pack_type,
    description: packJson.description as string | undefined,
    compatibility: manifest.compatibility,
    raw_data: rawJson,
    verified: true,
    source,
    loaded_at: new Date().toISOString(),
  };

  // Store the pack
  await chrome.storage.local.set({
    [`${PACK_STORAGE_KEYS.PACK_DATA_PREFIX}${packId}`]: pack,
  });

  // Update registry
  const metadata: PackMetadata = {
    pack_id: packId,
    pack_type: manifest.pack_type,
    version: packVersion,
    activation_date: new Date().toISOString(),
    author: manifest.author,
    description: pack.description,
  };

  const updatedPacks = [...packLoadState.activePacks, metadata];
  await chrome.storage.local.set({ [REGISTRY_KEY]: updatedPacks });

  packLoadState = {
    ...packLoadState,
    loaded: true,
    activePackCount: updatedPacks.length,
    activePacks: updatedPacks,
    lastLoadAttempt: new Date().toISOString(),
  };

  await chrome.storage.local.set({ [STATUS_KEY]: packLoadState });

  return { report, pack };
}

// ── Internal Helpers ──────────────────────────────────────────────────────

/**
 * Load the pack load status from chrome.storage.local.
 */
async function loadStatusFromStorage(): Promise<PackLoadStatus | null> {
  try {
    const result = await chrome.storage.local.get(STATUS_KEY);
    return (result[STATUS_KEY] as PackLoadStatus) ?? null;
  } catch {
    return null;
  }
}

/**
 * Load the active pack registry from chrome.storage.local.
 */
async function loadActiveRegistryFromStorage(): Promise<PackMetadata[]> {
  try {
    const result = await chrome.storage.local.get(REGISTRY_KEY);
    return (result[REGISTRY_KEY] as PackMetadata[]) ?? [];
  } catch {
    return [];
  }
}
