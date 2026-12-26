$ErrorActionPreference = "Stop"

$blockedPatterns = @(
    'GPL-',
    'AGPL',
    'SSPL',
    'Commons Clause',
    'NonCommercial',
    'non-commercial'
)

$scanPaths = @(
    'Cargo.toml',
    'crates',
    'apps',
    'packages'
)

$violations = @()
foreach ($path in $scanPaths) {
    if (Test-Path $path) {
        Get-ChildItem -Path $path -Recurse -File -Include *.toml,*.json,*.md,*.txt -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '[\\/](node_modules|target|\.gradle|\.git|\.venv|dist|build)[\\/]' } |
            ForEach-Object {
            $content = Get-Content -Raw -LiteralPath $_.FullName
            foreach ($pattern in $blockedPatterns) {
                if ($content -match [regex]::Escape($pattern)) {
                    $violations += "$($_.FullName) contains blocked/restricted license marker: $pattern"
                }
            }
        }
    }
}

if ($violations.Count -gt 0) {
    $violations | ForEach-Object { Write-Error $_ }
    throw "Blocked or restricted license markers found."
}

Write-Host "License placeholder check passed."

