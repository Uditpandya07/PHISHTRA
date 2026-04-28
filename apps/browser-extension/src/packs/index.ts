/**
 * Pack management barrel export.
 *
 * S7-T4: Load signed sample packs from extension storage
 *
 * Re-exports all public API from the packs subsystem for convenient
 * consumption by the background service worker and other modules.
 */

export {
  loadBundledPacks,
  getPackLoadStatus,
  getActivePacks,
  getPackById,
  removePack,
  clearAllPacks,
  importPackFromJson,
} from './pack-loader';

export { verifyPack, verifyPackSignature } from './pack-verifier';

export {
  PackType,
  PACK_STORAGE_KEYS,
  BUNDLED_PACK_PUBLIC_KEY_HEX,
  BUNDLED_PACK_SOURCES,
} from './pack-types';

export type {
  SignedManifest,
  Pack,
  PackMetadata,
  PackLoadStatus,
  VerificationReport,
  VerificationStep,
  ResourceChecksum,
  ProvenanceFields,
  CompatibilityRange,
} from './pack-types';
