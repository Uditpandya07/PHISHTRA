$ErrorActionPreference = "Stop"

$markdownFiles = Get-ChildItem -Path . -Recurse -Filter *.md -File | Where-Object {
    $_.FullName -notmatch '[\\/](target|node_modules|\.venv|\.git|\.gradle)[\\/]'
}

$missing = @()
$linkPattern = '\[[^\]]+\]\(([^)]+)\)'

foreach ($file in $markdownFiles) {
    $content = Get-Content -Raw -LiteralPath $file.FullName
    [regex]::Matches($content, $linkPattern) | ForEach-Object {
        $target = $_.Groups[1].Value
        if ($target -match '^(https?|mailto):') {
            return
        }
        if ($target -match '^#') {
            return
        }
        $cleanTarget = ($target -split '#')[0]
        if ([string]::IsNullOrWhiteSpace($cleanTarget)) {
            return
        }
        $baseDir = Split-Path -Parent $file.FullName
        $resolved = Join-Path $baseDir $cleanTarget
        if (-not (Test-Path $resolved)) {
            $missing += "$($file.FullName) -> $target"
        }
    }
}

if ($missing.Count -gt 0) {
    $missing | ForEach-Object { Write-Error "Missing markdown link: $_" }
    throw "Missing markdown links found."
}

Write-Host "Markdown link check passed."

