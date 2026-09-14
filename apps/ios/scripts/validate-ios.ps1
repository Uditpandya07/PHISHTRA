<#
.SYNOPSIS
    Validates the Phishtra iOS workspace, Xcode project, SPM manifest, and Bridging C-ABI headers.
#>

$iosRoot = Split-Path $PSScriptRoot -Parent
Write-Host "[Phishtra iOS] Validating iOS Architecture at: $iosRoot" -ForegroundColor Cyan

$requiredFiles = @(
    "Package.swift",
    "Phishtra.xcodeproj\project.pbxproj",
    "Phishtra\Info.plist",
    "Phishtra\PhishtraApp.swift",
    "Phishtra\Bridging\pg_ffi.h",
    "Phishtra\Bridging\module.modulemap",
    "Phishtra\Services\CoreScanner.swift",
    "SafariExtension\Info.plist",
    "SafariExtension\SafariWebExtensionHandler.swift",
    "ShareExtension\Info.plist",
    "ShareExtension\ShareViewController.swift",
    "MessageFilterExtension\Info.plist",
    "MessageFilterExtension\MessageFilterExtension.swift"
)

$missing = 0
foreach ($file in $requiredFiles) {
    $fullPath = Join-Path $iosRoot $file
    if (Test-Path $fullPath) {
        Write-Host "  [OK] $file" -ForegroundColor Green
    } else {
        Write-Host "  [MISSING] $file" -ForegroundColor Red
        $missing++
    }
}

# Validate C-ABI Header content
$headerPath = Join-Path $iosRoot "Phishtra\Bridging\pg_ffi.h"
if (Test-Path $headerPath) {
    $content = Get-Content $headerPath -Raw
    $requiredSymbols = @("pg_init_scanner", "pg_scan_url", "pg_free_string")
    foreach ($sym in $requiredSymbols) {
        if ($content -match $sym) {
            Write-Host "  [C-ABI OK] Found $sym in pg_ffi.h" -ForegroundColor Green
        } else {
            Write-Host "  [C-ABI MISSING] $sym not found in pg_ffi.h" -ForegroundColor Red
            $missing++
        }
    }
}

if ($missing -eq 0) {
    Write-Host "[Phishtra iOS] 100% Architecture Verification Passed!" -ForegroundColor Green
    exit 0
} else {
    Write-Error "[Phishtra iOS] Verification failed: $missing issues found."
    exit 1
}
