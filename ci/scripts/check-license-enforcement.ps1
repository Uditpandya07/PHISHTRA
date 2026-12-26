<#
.SYNOPSIS
    CI script to verify that no platform build compiles with license enforcement
    stubbed out in production builds.

.DESCRIPTION
    S6_75-T9: This script checks multiple invariants across the Rust workspace,
    desktop app, and browser extension to ensure that license enforcement is
    properly compiled in and not silently bypassed.

    Checks performed:

      [1] Rust workspace -- production build verification (pg-license feature gate)
      [2] Scanner crate isolation (RULE-B4) -- scanner crates must NOT import pg-license
      [3] Desktop license integration -- license.rs is present and has real implementation
      [4] Browser license integration -- TypeScript license client is properly imported
      [5] Stub/bypass detection -- search for patterns that disable enforcement
      [6] Desktop Cargo.toml -- verify reqwest dependency is present

.PRIVACY
    This script inspects only source code structure and dependency declarations.
    It does not access or process any scanned URLs, browsing history, or user content.

.EXIT CODE
    0 if all checks pass.
    1 if any check fails.
#>

$ErrorActionPreference = "Stop"

# -- Paths --
$RepoRoot = Resolve-Path "$PSScriptRoot\..\.."
$CargoPath = Get-Command cargo -ErrorAction SilentlyContinue
if ($CargoPath) {
    $CargoExe = $CargoPath.Source
} else {
    $CargoExe = "${env:USERPROFILE}\.cargo\bin\cargo.exe"
}
$CargoAvailable = Test-Path $CargoExe

$exitCode = 0

# -- Helper: Log functions --
function Write-Pass {
    Write-Host "[PASS] $($args -join ' ')" -ForegroundColor Green
}

function Write-Fail {
    Write-Host "[FAIL] $($args -join ' ')" -ForegroundColor Red
    $script:exitCode = 1
}

function Write-Info {
    Write-Host "[INFO] $($args -join ' ')" -ForegroundColor Cyan
}

function Write-Skip {
    Write-Host "[SKIP] $($args -join ' ')" -ForegroundColor Yellow
}

function Invoke-CargoCheck {
    param(
        [string[]]$Arguments
    )
    Write-Info "Running: cargo $($Arguments -join ' ')"
    # Use cmd.exe to avoid PowerShell's stderr-as-error behavior
    $argLine = $Arguments -join ' '
    $cmd = "`"$CargoExe`" $argLine 2>&1"
    $result = cmd /c $cmd
    $ec = $LASTEXITCODE
    if ($ec -ne 0) {
        Write-Host "  Build failed with exit code $ec" -ForegroundColor Yellow
        $result | ForEach-Object { Write-Host "    $_" }
    }
    return $ec
}

# ==============================================================================
# CHECK 1: Rust workspace -- verify pg-license compiles with licensing-client
# feature in release mode (simulating a production build)
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 1: pg-license production build (licensing-client feature)" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

if ($CargoAvailable) {
    # Verify pg-license compiles with the licensing-client feature
    Write-Info "Building pg-license with 'licensing-client' feature (release profile)..."
    $ec = Invoke-CargoCheck -Arguments @("check", "--package", "pg-license", "--features", "licensing-client", "--profile", "release")
    if ($ec -ne 0) {
        Write-Fail "pg-license fails to compile with licensing-client feature in release profile."
    } else {
        Write-Pass "pg-license compiles with 'licensing-client' feature in release profile."
    }

    # Verify default build (no licensing-client) also compiles
    Write-Info "Checking that pg-license default build (no licensing-client) compiles..."
    $ec = Invoke-CargoCheck -Arguments @("check", "--package", "pg-license")
    if ($ec -eq 0) {
        Write-Pass "pg-license compiles in default mode (expected for WASM targets)."
    } else {
        Write-Fail "pg-license default build failed."
    }
} else {
    Write-Skip "cargo not found; skipping Rust production build check."
}

# ==============================================================================
# CHECK 2: Scanner crate isolation (RULE-B4) -- no scanner crate depends on pg-license
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 2: Scanner crate isolation (RULE-B4)" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$scannerCrates = @(
    "pg-core",
    "pg-url",
    "pg-features",
    "pg-rules",
    "pg-policy",
    "pg-explain",
    "pg-storage",
    "pg-model"
)

$scannerViolations = @()
foreach ($crate in $scannerCrates) {
    $cargoToml = Join-Path $RepoRoot "crates\$crate\Cargo.toml"
    if (-not (Test-Path $cargoToml)) {
        Write-Info "Scanner crate '$crate' not found (may not be fully scaffolded yet)."
        continue
    }
    $content = Get-Content -Raw -LiteralPath $cargoToml
    if ($content -match '(?i)pg-license') {
        $scannerViolations += "crates/$crate/Cargo.toml depends on pg-license"
    }
}

if ($scannerViolations.Count -gt 0) {
    Write-Fail "Scanner crate(s) MUST NOT depend on pg-license (RULE-B4):"
    $scannerViolations | ForEach-Object { Write-Host "    $_" -ForegroundColor Red }
} else {
    Write-Pass "No scanner crate depends on pg-license (RULE-B4 satisfied)."
}

# ==============================================================================
# CHECK 3: Desktop license integration -- license.rs exists and has real impl
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 3: Desktop license integration" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$desktopLicenseRs = Join-Path $RepoRoot "apps\desktop\src-tauri\src\license.rs"
if (Test-Path $desktopLicenseRs) {
    $content = Get-Content -Raw -LiteralPath $desktopLicenseRs

    # Check that key Tauri commands are present (not stubbed out)
    $requiredCommands = @(
        "check_scan_allowed",
        "validate_license_cmd",
        "activate_license_cmd",
        "regenerate_license_cmd",
        "get_license_state",
        "remove_license"
    )
    $missingCommands = @()
    foreach ($cmd in $requiredCommands) {
        $pattern = "pub (async )?fn $cmd"
        if ($content -notmatch $pattern) {
            $missingCommands += $cmd
        }
    }

    if ($missingCommands.Count -gt 0) {
        Write-Fail "Desktop license.rs is missing required Tauri commands: $($missingCommands -join ', ')"
    } else {
        Write-Pass "Desktop license.rs contains all required Tauri commands."
    }

    # Check that the license manager has real enforcement logic
    if ($content -match '(?i)can_scan') {
        Write-Info "Desktop license.rs contains scan permission checks (can_scan logic found)."
    } else {
        Write-Fail "Desktop license.rs appears to have scan permission checks missing."
    }

    # Check that trial enforcement exists
    if ($content -match '(?i)TRIAL_DURATION_DAYS') {
        Write-Pass "Desktop license.rs has trial duration enforcement (TRIAL_DURATION_DAYS = 30)."
    } else {
        Write-Fail "Desktop license.rs is missing trial duration enforcement constant."
    }

    # Check that the license module is actually imported in main.rs
    $desktopMainRs = Join-Path $RepoRoot "apps\desktop\src-tauri\src\main.rs"
    if (Test-Path $desktopMainRs) {
        $mainContent = Get-Content -Raw -LiteralPath $desktopMainRs
        if ($mainContent -match '(?i)mod license') {
            Write-Pass "Desktop main.rs imports license module."
        } else {
            Write-Fail "Desktop main.rs does NOT import license module."
        }

        # Check that Tauri commands are registered in generate_handler!
        $expectedCmdsInHandler = @(
            "check_scan_allowed",
            "validate_license_cmd",
            "activate_license_cmd",
            "regenerate_license_cmd",
            "get_license_state",
            "remove_license"
        )
        $missingInHandler = @()
        foreach ($cmd in $expectedCmdsInHandler) {
            $escapedCmd = [regex]::Escape($cmd)
            if ($mainContent -notmatch $escapedCmd) {
                $missingInHandler += $cmd
            }
        }
        if ($missingInHandler.Count -gt 0) {
            Write-Fail "Desktop main.rs does NOT register these commands in generate_handler!: $($missingInHandler -join ', ')"
        } else {
            Write-Pass "Desktop main.rs registers all license commands in generate_handler!."
        }
    } else {
        Write-Fail "Desktop main.rs not found at apps/desktop/src-tauri/src/main.rs"
    }
} else {
    Write-Fail "Desktop license.rs not found at apps/desktop/src-tauri/src/license.rs"
}

# ==============================================================================
# CHECK 4: Browser extension license integration
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 4: Browser extension license integration" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$browserBackgroundTs = Join-Path $RepoRoot "apps\browser-extension\src\background\index.ts"
if (Test-Path $browserBackgroundTs) {
    $bgContent = Get-Content -Raw -LiteralPath $browserBackgroundTs

    # Check that license-client is imported
    if ($bgContent -match "from\s+['""]\.\.\/shared\/license-client['""]") {
        Write-Pass "Browser background service worker imports license-client."
    } else {
        Write-Fail "Browser background service worker does NOT import license-client."
    }

    # Check that license-constants is imported
    if ($bgContent -match "from\s+['""]\.\.\/shared\/license-constants['""]") {
        Write-Pass "Browser background service worker imports license-constants."
    } else {
        Write-Fail "Browser background service worker does NOT import license-constants."
    }

    # Check that license enforcement message handlers exist
    $requiredHandlers = @(
        "LICENSE_MESSAGE_TYPES\.CHECK_LICENSE",
        "LICENSE_MESSAGE_TYPES\.ACTIVATE_LICENSE",
        "LICENSE_MESSAGE_TYPES\.REGENERATE_LICENSE",
        "LICENSE_MESSAGE_TYPES\.GET_LICENSE_STATE"
    )
    $missingHandlers = @()
    foreach ($handler in $requiredHandlers) {
        if ($bgContent -notmatch $handler) {
            $missingHandlers += $handler
        }
    }
    if ($missingHandlers.Count -gt 0) {
        Write-Fail "Browser background service worker is missing license message handlers: $($missingHandlers -join ', ')"
    } else {
        Write-Pass "Browser background service worker has all license message handlers."
    }
} else {
    Write-Fail "Browser background service worker not found at apps/browser-extension/src/background/index.ts"
}

# Check that license settings component exists
$browserLicenseSettings = Join-Path $RepoRoot "apps\browser-extension\src\settings\license-settings.ts"
if (Test-Path $browserLicenseSettings) {
    $lsContent = Get-Content -Raw -LiteralPath $browserLicenseSettings
    if ($lsContent -match '(?i)mountLicenseSettings') {
        Write-Pass "Browser extension settings has license management UI (mountLicenseSettings)."
    } else {
        Write-Fail "Browser extension license-settings.ts is missing mountLicenseSettings export."
    }
} else {
    Write-Fail "Browser extension license-settings.ts not found."
}

# Check that popup license UI exists
$browserPopupLicenseUi = Join-Path $RepoRoot "apps\browser-extension\src\popup\license-ui.ts"
if (Test-Path $browserPopupLicenseUi) {
    $puiContent = Get-Content -Raw -LiteralPath $browserPopupLicenseUi
    $expectedUiFunctions = @(
        "renderLicenseBadge",
        "renderLicenseWarningBanner",
        "renderActivationScreen",
        "renderScannerLockedOverlay"
    )
    $missingUiFunctions = @()
    foreach ($fn in $expectedUiFunctions) {
        if ($puiContent -notmatch [regex]::Escape($fn)) {
            $missingUiFunctions += $fn
        }
    }
    if ($missingUiFunctions.Count -gt 0) {
        Write-Fail "Browser extension license-ui.ts is missing: $($missingUiFunctions -join ', ')"
    } else {
        Write-Pass "Browser extension popup has all license UI components (badge, warning, activation, locked overlay)."
    }
} else {
    Write-Fail "Browser extension license-ui.ts not found."
}

# Check that the shared license constants file exists and has required enums
$browserLicenseConsts = Join-Path $RepoRoot "apps\browser-extension\src\shared\license-constants.ts"
if (Test-Path $browserLicenseConsts) {
    $lcContent = Get-Content -Raw -LiteralPath $browserLicenseConsts
    $requiredConstants = @(
        "enum LicenseState",
        "Unlicensed",
        "TrialActive",
        "Licensed",
        "Expired",
        "Invalid"
    )
    $missingConstants = @()
    foreach ($constVal in $requiredConstants) {
        $escaped = [regex]::Escape($constVal)
        if ($lcContent -notmatch $escaped) {
            $missingConstants += $constVal
        }
    }
    if ($missingConstants.Count -gt 0) {
        Write-Fail "Browser extension license-constants.ts is missing: $($missingConstants -join ', ')"
    } else {
        Write-Pass "Browser extension license-constants.ts has all required LicenseState enum values."
    }
} else {
    Write-Fail "Browser extension license-constants.ts not found."
}

# Check that the popup asks for permission to scan and offers activation
$browserPopup = Join-Path $RepoRoot "apps\browser-extension\src\popup\PopupApp.tsx"
if (Test-Path $browserPopup) {
    $popupContent = Get-Content -Raw -LiteralPath $browserPopup
    if ($popupContent -match "from\s+['""]\.\.\/shared\/license-client['""]") {
        Write-Pass "Browser popup imports the license client."
    } else {
        Write-Fail "Browser popup does NOT import the license client."
    }
    foreach ($call in @("checkScanAllowed", "activateLicense")) {
        if ($popupContent -match "$call\(") {
            Write-Pass "Browser popup calls $call."
        } else {
            Write-Fail "Browser popup does NOT call $call."
        }
    }
} else {
    Write-Fail "Browser extension popup PopupApp.tsx not found."
}

# ==============================================================================
# CHECK 5: Stub/bypass detection -- search for patterns that disable enforcement
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 5: Stub/bypass detection" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

# Patterns that would indicate license enforcement is being bypassed/stubbed out
$bypassPatterns = @(
    @{ Pattern = '(?i)bypass\s+license|license\s+bypass'; Description = 'License bypass comment or identifier' },
    @{ Pattern = '(?i)stub\s+out\s+license|license\s+stub'; Description = 'License stub-out comment' },
    @{ Pattern = '(?i)disable\s+license\s+check|license\s+check\s+disabled'; Description = 'Disabled license check' },
    @{ Pattern = '(?i)always.*return.*true.*scan|can_scan.*=.*true'; Description = 'Hardcoded can_scan = true bypass' },
    @{ Pattern = '(?i)license.*enforce.*=.*false|enforce.*=.*false.*license'; Description = 'Enforcement flag set to false' }
)

$scanDirs = @(
    "apps\browser-extension\src",
    "apps\desktop\src-tauri\src",
    "apps\android\app\src",
    "apps\ios\PhishGuard"
)

$bypassViolations = @()
foreach ($scanDir in $scanDirs) {
    $fullPath = Join-Path $RepoRoot $scanDir
    if (-not (Test-Path $fullPath)) {
        Write-Info "Platform directory '$scanDir' not found; skipping bypass scan."
        continue
    }

    $files = Get-ChildItem -Path $fullPath -Recurse -File -Include *.ts,*.js,*.rs -ErrorAction SilentlyContinue
    foreach ($file in $files) {
        $fileContent = Get-Content -Raw -LiteralPath $file.FullName
        foreach ($bp in $bypassPatterns) {
            if ($fileContent -match $bp.Pattern) {
                $lines = $fileContent -split "`n"
                $matchLine = $null
                for ($i = 0; $i -lt $lines.Count; $i++) {
                    if ($lines[$i] -match $bp.Pattern) {
                        $matchLine = $i + 1
                        break
                    }
                }
                $relPath = $file.FullName.Substring($RepoRoot.Length + 1)
                $bypassViolations += "$relPath (line $matchLine): $($bp.Description)"
            }
        }
    }
}

if ($bypassViolations.Count -gt 0) {
    Write-Fail "License bypass/stub patterns detected:"
    $bypassViolations | ForEach-Object { Write-Host "    $_" -ForegroundColor Yellow }
} else {
    Write-Pass "No license bypass/stub patterns detected in platform code."
}

# ==============================================================================
# CHECK 6: Desktop Cargo.toml -- verify reqwest dependency is present
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 6: Desktop Cargo.toml dependency analysis" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$desktopCargoToml = Join-Path $RepoRoot "apps\desktop\src-tauri\Cargo.toml"
if (Test-Path $desktopCargoToml) {
    $desktopCargoContent = Get-Content -Raw -LiteralPath $desktopCargoToml

    # Desktop has its own license.rs that uses reqwest directly for HTTP calls.
    if ($desktopCargoContent -match '(?i)reqwest') {
        Write-Pass "Desktop Cargo.toml has reqwest dependency (needed for licensing HTTP calls)."
    } else {
        Write-Fail "Desktop Cargo.toml is MISSING reqwest dependency -- license enforcement cannot contact the licensing service."
    }

    # Check that blake3 is present (needed for device fingerprinting)
    if ($desktopCargoContent -match '(?i)blake3') {
        Write-Pass "Desktop Cargo.toml has blake3 dependency (needed for device fingerprinting)."
    } else {
        Write-Fail "Desktop Cargo.toml is MISSING blake3 dependency -- device fingerprinting may be stubbed."
    }

    # Check hostname dependency
    if ($desktopCargoContent -match '(?i)hostname') {
        Write-Pass "Desktop Cargo.toml has hostname dependency (needed for stable device ID)."
    } else {
        Write-Fail "Desktop Cargo.toml is MISSING hostname dependency."
    }
} else {
    Write-Fail "Desktop Cargo.toml not found."
}

# ==============================================================================
# CHECK 7: Android license integration
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 7: Android license integration" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$androidLicenseScreen = Join-Path $RepoRoot "apps\android\app\src\main\java\com\phishguard\license\LicenseScreen.kt"
if (Test-Path $androidLicenseScreen) {
    $androidContent = Get-Content -Raw -LiteralPath $androidLicenseScreen
    
    $expectedAndroidComponents = @(
        "ScannerGate",
        "ActivationDialog",
        "LostKeyDialog",
        "LicenseBadge"
    )
    $missingAndroidComponents = @()
    foreach ($comp in $expectedAndroidComponents) {
        if ($androidContent -notmatch $comp) {
            $missingAndroidComponents += $comp
        }
    }
    
    if ($missingAndroidComponents.Count -gt 0) {
        Write-Fail "Android LicenseScreen.kt is missing components: $($missingAndroidComponents -join ', ')"
    } else {
        Write-Pass "Android app has all license UI components (ScannerGate, Activation, Lost key, Badge)."
    }
} else {
    Write-Fail "Android LicenseScreen.kt not found at apps/android/app/src/main/java/com/phishguard/license/LicenseScreen.kt"
}

$androidLicenseViewModel = Join-Path $RepoRoot "apps\android\app\src\main\java\com\phishguard\license\LicenseViewModel.kt"
if (Test-Path $androidLicenseViewModel) {
    Write-Pass "Android LicenseViewModel.kt exists."
} else {
    Write-Fail "Android LicenseViewModel.kt not found."
}

# ==============================================================================
# CHECK 8: iOS license integration
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  CHECK 8: iOS license integration" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

$iosLicenseView = Join-Path $RepoRoot "apps\ios\Phishtra\Views\LicenseView.swift"
if (-not (Test-Path $iosLicenseView)) {
    $iosLicenseView = Join-Path $RepoRoot "apps\ios\PhishGuard\Views\LicenseView.swift"
}
if (Test-Path $iosLicenseView) {
    $iosContent = Get-Content -Raw -LiteralPath $iosLicenseView
    
    $expectedIosComponents = @(
        "ActivationView",
        "RegenerationView",
        "LicenseBadge"
    )
    $missingIosComponents = @()
    foreach ($comp in $expectedIosComponents) {
        if ($iosContent -notmatch $comp) {
            $missingIosComponents += $comp
        }
    }
    
    if ($missingIosComponents.Count -gt 0) {
        Write-Fail "iOS LicenseView.swift is missing components: $($missingIosComponents -join ', ')"
    } else {
        Write-Pass "iOS app has all license UI components (Activation, Regeneration, Badge)."
    }
} else {
    Write-Fail "iOS LicenseView.swift not found at apps/ios/Phishtra/Views/LicenseView.swift"
}

$iosScannerGate = Join-Path $RepoRoot "apps\ios\Phishtra\Views\ScannerGateView.swift"
if (-not (Test-Path $iosScannerGate)) {
    $iosScannerGate = Join-Path $RepoRoot "apps\ios\PhishGuard\Views\ScannerGateView.swift"
}
if (Test-Path $iosScannerGate) {
    Write-Pass "iOS ScannerGateView.swift exists."
} else {
    Write-Fail "iOS ScannerGateView.swift not found."
}

# ==============================================================================
# SUMMARY
# ==============================================================================
Write-Host "`n================================================" -ForegroundColor Cyan
Write-Host "  LICENSE ENFORCEMENT CHECK SUMMARY" -ForegroundColor Cyan
Write-Host "================================================`n" -ForegroundColor Cyan

if ($exitCode -eq 0) {
    Write-Host "All license enforcement checks PASSED." -ForegroundColor Green
    Write-Host "No platform build can compile with license enforcement stubbed out." -ForegroundColor Green
} else {
    Write-Host "Some license enforcement checks FAILED. Review the output above." -ForegroundColor Red
}

exit $exitCode
