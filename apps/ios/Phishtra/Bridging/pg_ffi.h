/**
 * pg_ffi.h - C-ABI bindings for Phishtra pg-core Rust engine on iOS
 *
 * Exposes core scanning functions for Phishtra iOS app, Safari Extension,
 * Share Extension, and Message Filter Extension.
 */

#ifndef PG_FFI_H
#define PG_FFI_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

/**
 * Initialize scanner with default configuration.
 * Returns 0 on success, -1 on lock error.
 */
int32_t pg_init_scanner(void);

/**
 * Load a RulePack JSON string into the initialized scanner.
 * Returns 0 on success, negative on failure.
 */
int32_t pg_load_rules_json(const char *rules_json);

/// Replace the user allow/block lists (JSON array). 0 ok, -1 lock, -2 bad input, -3 validation failure.
char *pg_set_user_rules(const char *rules_json);

/**
 * Apply a cryptographically signed rule pack update (.pack bytes).
 * Returns 0 on success, negative on failure (-4 sig, -5 checksum, -3 compile).
 */
int32_t pg_apply_signed_pack(const uint8_t *pack_bytes, uintptr_t pack_len, const char *pubkey_hex);

/**
 * Apply signed rules provided as separate manifest and rules JSON strings.
 * Returns 0 on success, negative on failure.
 */
int32_t pg_apply_signed_rules(const char *manifest_json, const char *rules_json, const char *pubkey_hex);

/**
 * Scan a URL string with given context (0: background, 1: browser click, 2: clipboard).
 * Returns JSON allocated on Rust heap. Caller MUST call pg_free_string.
 */
char* pg_scan_url(const char* url, uint8_t context);

/**
 * Scan multiple URLs in a batch.
 * Returns JSON allocated on Rust heap. Caller MUST call pg_free_string.
 */
char* pg_scan_batch(const char* batch_json);

/**
 * Free a string allocated by Rust FFI.
 */
void pg_free_string(char* s);

/**
 * Returns version string of pg-core.
 */
char* pg_version(void);

/**
 * Restore persisted highest accepted versions per pack_id from JSON.
 */
int32_t pg_seed_pack_versions(const char* versions_json);

/**
 * Export highest accepted versions per pack_id as JSON. Caller MUST call pg_free_string.
 */
char* pg_get_pack_versions(void);

#ifdef __cplusplus
}
#endif

#endif /* PG_FFI_H */
