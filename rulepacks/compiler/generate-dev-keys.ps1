<#
.SYNOPSIS
    Generate Ed25519 key pair for local development signing of PhishGuard AI packs.

.DESCRIPTION
    This script generates an Ed25519 key pair for signing rule packs, model packs,
    and policy packs during local development. The private key is stored outside
    the repository tree to prevent accidental commits. The public key is output
    in a format suitable for CI verification and test fixture configuration.

    IMPORTANT: These are DEVELOPMENT keys only. Production signing uses
    hardware security modules (HSMs) or cloud KMS with access control.

.PARAMETER KeyDir
    Directory where the generated keys will be stored. Defaults to a
    '.pg-keys' directory in the user's home folder ($HOME/.pg-keys).

.PARAMETER KeyName
    Base name for the key files. Defaults to 'dev-signing-key'.

.OUTPUTS
    - <KeyDir>/<KeyName>.pkcs8  — Private key in PKCS#8 v2 format (PEM)
    - <KeyDir>/<KeyName>.pub    — Public key as raw 32-byte hex string
    - Console output with key fingerprint information

.EXAMPLE
    .\generate-dev-keys.ps1

    Generates keys in $HOME/.pg-keys/ with default naming.

.EXAMPLE
    .\generate-dev-keys.ps1 -KeyDir "C:\keys" -KeyName "my-key"

    Generates keys in C:\keys\ with the specified name.

.NOTES
    Requires Rust with the 'ed25519-dalek' and 'hex' crates installed.
    Run 'cargo install --path crates/pg-update' if needed for dependencies.
#>

param(
    [string]$KeyDir = "$HOME\.pg-keys",
    [string]$KeyName = "dev-signing-key"
)

# Ensure OpenSSL is available
$openssl = Get-Command "openssl" -ErrorAction SilentlyContinue
if (-not $openssl) {
    Write-Error "OpenSSL is required but not found on PATH. Install OpenSSL (e.g., via 'choco install openssl' or WSL)."
    exit 1
}

# Create key directory if it doesn't exist
if (-not (Test-Path -Path $KeyDir)) {
    New-Item -ItemType Directory -Path $KeyDir -Force | Out-Null
    Write-Host "Created key directory: $KeyDir"
}

# Protect the directory (basic Windows security - remove inheritance)
try {
    icacls $KeyDir /inheritance:d /grant ("$env:USERNAME`:(R,W)") /Q 2>$null
} catch {
    Write-Warning "Could not restrict key directory permissions. Ensure the directory is not world-readable."
}

# Full paths
$privateKeyPath = Join-Path -Path $KeyDir -ChildPath "$KeyName.pkcs8"
$publicKeyPath = Join-Path -Path $KeyDir -ChildPath "$KeyName.pub"

# Check if keys already exist
if ((Test-Path $privateKeyPath) -or (Test-Path $publicKeyPath)) {
    Write-Host "Keys with name '$KeyName' already exist in $KeyDir" -ForegroundColor Yellow
    Write-Host "Delete them first or use a different -KeyName parameter." -ForegroundColor Yellow
    exit 1
}

Write-Host "Generating Ed25519 key pair..." -ForegroundColor Green

# Step 1: Generate Ed25519 private key using OpenSSL
# OpenSSL on Windows typically supports Ed25519 from version 1.1.1+
$tempPrivKey = [System.IO.Path]::GetTempFileName()
try {
    # Generate private key
    $genResult = & $openssl genpkey -algorithm ED25519 -out $tempPrivKey 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to generate Ed25519 private key. OpenSSL error: $genResult"
        Remove-Item $tempPrivKey -Force -ErrorAction SilentlyContinue
        exit 1
    }

    # Convert to PKCS#8 PEM format for compatibility
    & $openssl pkey -in $tempPrivKey -out $privateKeyPath -outform PEM 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to convert private key to PKCS#8 format."
        Remove-Item $tempPrivKey -Force -ErrorAction SilentlyContinue
        exit 1
    }

    # Extract public key as raw hex bytes
    $pubKeyTemp = [System.IO.Path]::GetTempFileName()
    & $openssl pkey -in $tempPrivKey -pubout -out $pubKeyTemp -outform DER 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to extract public key."
        Remove-Item $tempPrivKey, $pubKeyTemp -Force -ErrorAction SilentlyContinue
        exit 1
    }

    # Read the DER public key (32 bytes for Ed25519, after the DER header)
    $pubKeyBytes = [System.IO.File]::ReadAllBytes($pubKeyTemp)
    # Ed25519 public key is the last 32 bytes of the DER SubjectPublicKeyInfo
    if ($pubKeyBytes.Length -lt 32) {
        Write-Error "Unexpected public key length: $($pubKeyBytes.Length) bytes"
        Remove-Item $tempPrivKey, $pubKeyTemp -Force -ErrorAction SilentlyContinue
        exit 1
    }
    $rawPubKey = $pubKeyBytes[-32..-1]
    $pubKeyHex = ($rawPubKey | ForEach-Object { $_.ToString("x2") }) -join ""
    [System.IO.File]::WriteAllText($publicKeyPath, $pubKeyHex)

    # Clean up temp files
    Remove-Item $pubKeyTemp -Force -ErrorAction SilentlyContinue
    Remove-Item $tempPrivKey -Force -ErrorAction SilentlyContinue

    # Secure the private key file (read-only for current user)
    icacls $privateKeyPath /inheritance:d /grant ("$env:USERNAME`:(R)") /Q 2>$null

    # Compute fingerprint (SHA-256 of raw public key)
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    $fingerprintBytes = $sha256.ComputeHash($rawPubKey)
    $fingerprint = ($fingerprintBytes[0..3] | ForEach-Object { $_.ToString("x2") }) -join ""

    Write-Host "`n=== Key Generation Complete ===" -ForegroundColor Green
    Write-Host "Private key: $privateKeyPath" -ForegroundColor Cyan
    Write-Host "Public key:  $publicKeyPath" -ForegroundColor Cyan
    Write-Host "Public key (hex): $pubKeyHex" -ForegroundColor Cyan
    Write-Host "Fingerprint: $fingerprint..." -ForegroundColor Cyan
    Write-Host "`nWARNING: Keep the private key secure. Never commit it to the repository." -ForegroundColor Yellow
    Write-Host "The private key file has been set to read-only for the current user." -ForegroundColor Yellow

    # Output public key in Rust array format for easy inclusion in tests
    Write-Host "`nRust array format for tests:" -ForegroundColor Magenta
    $rustArray = ($rawPubKey | ForEach-Object { "0x$($_.ToString("x2"))" }) -join ", "
    Write-Host "[$rustArray]" -ForegroundColor Magenta

} catch {
    Write-Error "Key generation failed: $_"
    Remove-Item $tempPrivKey -Force -ErrorAction SilentlyContinue
    Remove-Item $pubKeyTemp -Force -ErrorAction SilentlyContinue
    exit 1
}
