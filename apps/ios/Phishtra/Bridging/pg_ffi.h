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
 * Initialize scanner with signed rulepack bytes.
 * Returns 0 on success, negative on signature/format failure.
 */
int32_t pg_init_scanner(const uint8_t* pack_data, uintptr_t pack_len);

/**
 * Scan a URL string with given context (0: generic, 1: browser click, 2: message link).
 * Returns JSON allocated on Rust heap. Caller MUST call pg_free_string.
 */
char* pg_scan_url(const char* url, uint32_t context);

/**
 * Free a string allocated by Rust FFI.
 */
void pg_free_string(char* s);

/**
 * Returns version string of pg-core.
 */
const char* pg_version(void);

#ifdef __cplusplus
}
#endif

#endif /* PG_FFI_H */
