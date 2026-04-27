# check-ffi-header.ps1
# Verifies the FFI C header file (pg_ffi.h) can be generated using cbindgen.
#
# This script checks:
# 1. The pg-ffi crate builds with the `ffi-header` feature flag
# 2. The cbindgen header generation produces valid output
#
# Exit codes:
#   0 - FFI header generation succeeded
#   1 - FFI header generation failed

$ErrorActionPreference = "Stop"

Write-Host "=== FFI Header (cbindgen) Generation Check ===" -ForegroundColor Cyan

Write-Host "Building pg-ffi with ffi-header feature..." -ForegroundColor Cyan
cargo build -p pg-ffi --features ffi-header 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "FAILED: FFI header build failed with exit code $LASTEXITCODE" -ForegroundColor Red
    exit 1
}

# Check if the generated header exists
$crateDir = Join-Path (Get-Location) "crates\pg-ffi"
$headerPath = Join-Path $crateDir "pg_ffi.h"

if (Test-Path $headerPath) {
    Write-Host "PASSED: pg_ffi.h generated successfully at: $headerPath" -ForegroundColor Green
    $content = Get-Content $headerPath -Raw
    Write-Host "Header size: $($content.Length) bytes" -ForegroundColor Gray

    # Basic sanity checks on the header content
    if ($content -match "pg_scan_url" -and $content -match "pg_free_string" -and $content -match "pg_init_scanner") {
        Write-Host "PASSED: Header contains expected function declarations" -ForegroundColor Green
    } else {
        Write-Host "FAILED: Header is missing expected function declarations" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "FAILED: pg_ffi.h was not generated at $headerPath" -ForegroundColor Red
    exit 1
}

exit 0
