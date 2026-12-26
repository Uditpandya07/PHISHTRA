$ErrorActionPreference = "Stop"

$cargoCommand = Get-Command cargo -ErrorAction SilentlyContinue
$cargoPath = if ($cargoCommand) { $cargoCommand.Source } else { Join-Path $env:USERPROFILE ".cargo\bin\cargo.exe" }

if (-not (Test-Path $cargoPath)) {
    Write-Warning "cargo not found; skipping Rust workspace tests in this environment."
    exit 0
}

if (-not $env:CARGO_TARGET_DIR) {
    $env:CARGO_TARGET_DIR = Join-Path $env:TEMP "phishguard-cargo-target"
}

# Step 1: Format check
Write-Host "Running cargo fmt..."
& $cargoPath fmt --all -- --check
if ($LASTEXITCODE -ne 0) {
    throw "Format check failed."
}

# Step 2: Workspace unit tests
Write-Host "Running cargo test (workspace)..."
& $cargoPath test --workspace --exclude phishtra-desktop -- --test-threads=1
if ($LASTEXITCODE -ne 0) {
    throw "Unit tests failed."
}

# Step 2b: All-features tests for crates with optional feature-gated modules (sandbox, ast)
Write-Host "Running cargo test --all-features (pg-core, pg-features)..."
& $cargoPath test -p pg-core -p pg-features --all-features -- --test-threads=1
if ($LASTEXITCODE -ne 0) {
    throw "All-features unit tests failed."
}

# Step 3: Golden corpus evaluation
Write-Host "Running golden corpus evaluation..."
& $cargoPath test --package pg-core --test golden_corpus -- --nocapture
if ($LASTEXITCODE -ne 0) {
    throw "Golden corpus evaluation failed. See test output above for details."
}

Write-Host "All core tests passed."
