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

# The signed test packs are not in git (*.pack is ignored), so create them when they are missing.
if (-not (Test-Path "test-fixtures/packs/valid/sample-rules.signed.pack")) {
    Write-Host "Generating signed test packs..."
    & $cargoPath run -p fixture-gen
    if ($LASTEXITCODE -ne 0) {
        throw "Generating the signed test packs failed."
    }
}

# The accuracy benchmark needs two large URL lists that are not in git. Without them it
# measures nothing (its false positive rate is 0/0), so skip it and say so.
$testArgs = @("--test-threads=1")
if (-not ((Test-Path "phishing-100k.txt") -and (Test-Path "top-1m.csv"))) {
    Write-Warning "phishing-100k.txt or top-1m.csv is missing; SKIPPING the accuracy benchmark."
    $testArgs += @("--skip", "test_accuracy_and_false_positive_negative_rates")
}

# Step 2: Workspace unit tests
Write-Host "Running cargo test (workspace)..."
& $cargoPath test --workspace --exclude phishtra-desktop -- $testArgs
if ($LASTEXITCODE -ne 0) {
    throw "Unit tests failed."
}

# Step 2b: All-features tests for crates with optional feature-gated modules (sandbox, ast)
Write-Host "Running cargo test --all-features (pg-core, pg-features)..."
& $cargoPath test -p pg-core -p pg-features --all-features -- $testArgs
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
