<#
.SYNOPSIS
    Generates a production/upload signing keystore for Phishtra Android release.
.DESCRIPTION
    Creates a 2048-bit RSA keystore using Java's keytool for signing release APKs and AABs.
#>

param(
    [string]$KeystorePath = "phishtra-upload-keystore.jks",
    [string]$Alias = "phishtra-upload",
    [string]$Password = "phishtra-release-secure-key-2026",
    [int]$ValidityDays = 10000
)

$targetPath = Join-Path (Split-Path $PSScriptRoot -Parent) $KeystorePath

if (Test-Path $targetPath) {
    Write-Host "[Phishtra] Release keystore already exists at $targetPath" -ForegroundColor Green
    exit 0
}

Write-Host "[Phishtra] Generating release keystore at: $targetPath" -ForegroundColor Cyan

$keytool = "keytool"
if ($env:JAVA_HOME) {
    $javaKeytool = Join-Path $env:JAVA_HOME "bin\keytool.exe"
    if (Test-Path $javaKeytool) { $keytool = $javaKeytool }
}

$dname = "CN=Phishtra Security, OU=Security Engineering, O=Phishtra, L=San Francisco, ST=California, C=US"

& $keytool -genkeypair `
    -alias $Alias `
    -keyalg RSA `
    -keysize 2048 `
    -validity $ValidityDays `
    -keystore $targetPath `
    -storepass $Password `
    -keypass $Password `
    -dname $dname

if ($LASTEXITCODE -eq 0) {
    Write-Host "[Phishtra] Successfully generated release keystore at $targetPath" -ForegroundColor Green
} else {
    Write-Error "[Phishtra] Failed to generate release keystore with keytool."
}
