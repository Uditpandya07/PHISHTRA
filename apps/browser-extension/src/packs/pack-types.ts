/**
 * TypeScript types for signed pack management.
 *
 * S7-T4: Load signed sample packs from extension storage
 *
 * These types mirror the Rust `pg-update` crate's data models:
 * - `SignedManifest` (from `pg-update::manifest`)
 * - `Pack` (from `pg-update::models`)
 * - `PackMetadata` (from `pg-update::models`)
 * - `VerificationReport` (from `pg-update::manifest`)
 * - `PackType` enum
 *
 * # Privacy
 *
 * - Pack data is stored locally in `chrome.storage.local` — no external upload.
 * - Pack signatures are verified locally using Web Crypto (SubtleCrypto).
 * - No pack URLs or metadata is transmitted to external servers.
 *
 * # Security
 *
 * - All packs MUST be verified before activation.
 * - Signature verification uses Ed25519 (via SubtleCrypto).
 * - The public key for verification is bundled with the extension.
 * - Unverified or corrupted packs are rejected with a detailed report.
 */

// ── Pack Type ──────────────────────────────────────────────────────────────

/**
 * The type of content a pack carries.
 * Mirrors `pg-update::manifest::PackType`.
 */
export enum PackType {
  /** A set of detection rules for the rule engine. */
  RulePack = 'rule',
  /** An offline ML model for the model score provider. */
  ModelPack = 'model',
  /** A policy configuration pack that adjusts risk thresholds. */
  PolicyPack = 'policy',
  /** A set of localisation strings for UI text. */
  LocalizationPack = 'localization',
}

// ── Resource Checksum ──────────────────────────────────────────────────────

/**
 * A verifiable checksum entry describing a single resource within a pack.
 * Mirrors `pg-update::manifest::ResourceChecksum`.
 */
export interface ResourceChecksum {
  /** The relative file path of the resource within the pack. */
  readonly path: string;
  /** The SHA-256 hex-encoded hash of the resource file content. */
  readonly sha256: string;
}

// ── Provenance ─────────────────────────────────────────────────────────────

/**
 * Metadata describing the provenance of a signed pack.
 * Mirrors `pg-update::manifest::ProvenanceFields`.
 */
export interface ProvenanceFields {
  /** URL or path to the source repository that produced this pack. */
  readonly source_repo?: string;
  /** Git commit hash at which this pack was built. */
  readonly build_commit?: string;
  /** Name or identifier of the reviewer who approved this pack. */
  readonly reviewer?: string;
}

// ── Compatibility Range ────────────────────────────────────────────────────

/**
 * Compatibility constraints that a pack declares.
 * Mirrors `pg-update::manifest::CompatibilityRange`.
 */
export interface CompatibilityRange {
  /** Minimum app version that can consume this pack (inclusive). */
  readonly min_app_version: string;
  /** Maximum app version that can consume this pack (inclusive). */
  readonly max_app_version?: string;
  /** Minimum core engine semver required to load this pack. */
  readonly min_core_version: string;
}

// ── Signed Manifest ────────────────────────────────────────────────────────

/**
 * The signed update manifest that accompanies every pack.
 * Mirrors `pg-update::manifest::SignedManifest`.
 */
export interface SignedManifest {
  /** Manifest schema version (e.g., "1.0.0"). */
  readonly manifest_version: string;
  /** The type of content in this pack. */
  readonly pack_type: PackType;
  /** Human-readable name of the author or organisation. */
  readonly author: string;
  /** ISO-8601 timestamp when this manifest was created. */
  readonly created_at: string;
  /** SemVer-compatible version range this pack targets. */
  readonly compatibility: CompatibilityRange;
  /** The minimum core engine semver required. */
  readonly min_core_version: string;
  /** Checksums for all resources included in this pack. */
  readonly checksums: ResourceChecksum[];
  /** The Ed25519 signature (hex-encoded) of the serialised manifest. */
  readonly signature?: string;
  /** The identifier of the signing key used (for key rotation tracking). */
  readonly signing_key_id?: string;
  /** Provenance metadata about how this pack was built and reviewed. */
  readonly provenance?: ProvenanceFields;
}

// ── Pack ───────────────────────────────────────────────────────────────────

/**
 * A loaded pack that has been at least partially verified.
 * Mirrors `pg-update::models::Pack`.
 */
export interface Pack {
  /** The signed manifest describing this pack's contents. */
  readonly manifest: SignedManifest;
  /** Unique identifier for this pack (UUID format). */
  readonly pack_id: string;
  /** Semantic version of this specific pack. */
  readonly version: string;
  /** The type of content this pack carries. */
  readonly pack_type: PackType;
  /** Human-readable description of the pack's purpose. */
  readonly description?: string;
  /** Compatibility constraints for this pack. */
  readonly compatibility: CompatibilityRange;
  /** The raw JSON bytes of the pack loaded from storage as a string. */
  readonly raw_data: string;
  /** Whether the pack's signature has been verified. */
  readonly verified: boolean;
  /** The pack source identifier (e.g., 'bundled', 'update'). */
  readonly source: string;
  /** ISO-8601 timestamp of when the pack was loaded. */
  readonly loaded_at: string;
}

// ── Pack Metadata ──────────────────────────────────────────────────────────

/**
 * Pack metadata stored in the active pack registry.
 * Mirrors `pg-update::models::PackMetadata`.
 */
export interface PackMetadata {
  /** Unique pack identifier. */
  readonly pack_id: string;
  /** Pack type as string. */
  readonly pack_type: string;
  /** Semantic version. */
  readonly version: string;
  /** ISO-8601 timestamp of activation. */
  readonly activation_date: string;
  /** Author of the pack. */
  readonly author?: string;
  /** Description of the pack. */
  readonly description?: string;
}

// ── Verification Step ──────────────────────────────────────────────────────

/**
 * A single step within a verification report.
 * Mirrors `pg-update::manifest::VerificationStep`.
 */
export interface VerificationStep {
  /** Name of the verification check performed. */
  check: string;
  /** Whether this check passed. */
  passed: boolean;
  /** Optional detail about the check outcome. */
  detail?: string;
}

// ── Verification Report ────────────────────────────────────────────────────

/**
 * A report summarising the result of verifying a pack.
 * Mirrors `pg-update::manifest::VerificationReport`.
 */
export interface VerificationReport {
  /** Whether the pack passed all verification checks. */
  verified: boolean;
  /** The pack ID if verification succeeded. */
  pack_id?: string;
  /** The pack type as a string. */
  pack_type?: string;
  /** Pack version string. */
  version?: string;
  /** Human-readable list of verification steps and their outcomes. */
  steps: VerificationStep[];
}

// ── Pack Load Status ──────────────────────────────────────────────────────

/**
 * Overall status of the pack loading subsystem.
 */
export interface PackLoadStatus {
  /** Whether packs have been loaded at least once. */
  readonly loaded: boolean;
  /** The number of active (verified) packs loaded. */
  readonly activePackCount: number;
  /** Array of active pack metadata. */
  readonly activePacks: PackMetadata[];
  /** Any error that occurred during loading. */
  readonly error: string | null;
  /** ISO-8601 timestamp of the last load attempt. */
  readonly lastLoadAttempt: string | null;
}

// ── Storage Keys ──────────────────────────────────────────────────────────

/** Storage keys for pack-related data in chrome.storage.local. */
export const PACK_STORAGE_KEYS = {
  /** Prefix for stored pack data: packs:{pack_id} */
  PACK_DATA_PREFIX: 'packs:',
  /** Registry of active pack metadata. */
  ACTIVE_PACKS_REGISTRY: 'packs:active_registry',
  /** Pack load status. */
  PACK_STATUS: 'packs:status',
  /** Persisted highest accepted SemVer per pack_id (rollback protection floor). */
  PACK_VERSION_FLOORS: 'packs:version_floors',
} as const;

// ── Public Key ─────────────────────────────────────────────────────────────

/**
 * The built-in Ed25519 public key used to verify bundled packs.
 * This is a hex-encoded 32-byte Ed25519 verifying key.
 *
 * During development, this matches the key used by fixture-gen.
 * In production, this is replaced with the official Phishtra signing key.
 *
 * Current development public key (hex, 64 chars):
 *   40d30dc96bd9314a84031d22ae7b06aa6757494f1eb8b66759e1d222c224a1fc
 */
declare const PACK_PUBLIC_KEY_HEX_BUILD: string | undefined;

const DEV_PACK_PUBLIC_KEY_HEX =
  '40d30dc96bd9314a84031d22ae7b06aa6757494f1eb8b66759e1d222c224a1fc';

export const BUNDLED_PACK_PUBLIC_KEY_HEX =
  typeof PACK_PUBLIC_KEY_HEX_BUILD !== 'undefined' && PACK_PUBLIC_KEY_HEX_BUILD
    ? PACK_PUBLIC_KEY_HEX_BUILD
    : DEV_PACK_PUBLIC_KEY_HEX;

/** The list of pack source files bundled with the extension. */
export const BUNDLED_PACK_SOURCES: string[] = [
  'assets/packs/sample-rules.signed.pack',
] as const;
