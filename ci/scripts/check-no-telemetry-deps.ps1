$ErrorActionPreference = "Stop"

$blockedTerms = @(
    'firebase',
    'crashlytics',
    'sentry',
    'segment',
    'mixpanel',
    'amplitude',
    'appcenter',
    'datadog',
    'newrelic',
    'telemetry',
    'analytics',
    'admob',
    'adjust',
    'appsflyer'
)

$scanRoots = @('apps', 'crates', 'packages', 'Cargo.toml')
$manifestNames = @('package.json', 'Cargo.toml', 'build.gradle', 'build.gradle.kts', 'Package.swift')
$violations = @()

foreach ($root in $scanRoots) {
    if (Test-Path $root) {
        $item = Get-Item $root
        if ($item.PSIsContainer) {
            $files = Get-ChildItem -Path $root -Recurse -File -Include $manifestNames -ErrorAction SilentlyContinue |
                Where-Object {
                    $_.FullName -notmatch '[\\/](node_modules|target|\.gradle|\.git|\.venv|dist|build)[\\/]'
                }
        }
        else {
            $files = @($item)
        }

        foreach ($file in $files) {
            $content = Get-Content -Raw -LiteralPath $file.FullName
            foreach ($term in $blockedTerms) {
                if ($content -match "(?i)\b$([regex]::Escape($term))\b") {
                    $violations += "$($file.FullName) contains telemetry/analytics marker: $term"
                }
            }
        }
    }
}

if ($violations.Count -gt 0) {
    $violations | ForEach-Object { Write-Error $_ }
    throw "Telemetry or analytics markers found."
}

Write-Host "No telemetry dependency markers found."
