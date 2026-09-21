<#
.SYNOPSIS
    Registers the Phishtra Native Messaging Host manifest in the Windows Registry
    for Chrome, Edge, and Chromium-based browsers.
#>

$manifestPath = Join-Path $PSScriptRoot "com.phishtra.native_host.json"
$resolvedManifest = (Resolve-Path $manifestPath).Path

Write-Host "[Phishtra Desktop] Registering Native Messaging Host manifest at: $resolvedManifest" -ForegroundColor Cyan

$targets = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.phishtra.native_host",
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.phishtra.native_host"
)

foreach ($keyPath in $targets) {
    if (!(Test-Path $keyPath)) {
        New-Item -Path $keyPath -Force | Out-Null
    }
    Set-ItemProperty -Path $keyPath -Name "(default)" -Value $resolvedManifest
    Write-Host "  [OK] Registered to $keyPath" -ForegroundColor Green
}

Write-Host "[Phishtra Desktop] Native Messaging Host registration complete." -ForegroundColor Green
