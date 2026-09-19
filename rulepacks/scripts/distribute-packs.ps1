<#
.SYNOPSIS
    Compiles production rulepacks and distributes rules.pack across all client application asset paths.
#>

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$compilerScript = Join-Path $repoRoot "rulepacks\compiler\build-rulepacks.py"
$distPack = Join-Path $repoRoot "rulepacks\dist\rules.pack"

Write-Host "[Phishtra Rulepacks] Compiling production rules.pack..." -ForegroundColor Cyan
& python $compilerScript

if ($LASTEXITCODE -ne 0 -or !(Test-Path $distPack)) {
    Write-Error "[Phishtra Rulepacks] Failed to compile rules.pack."
    exit 1
}

$destinations = @(
    (Join-Path $repoRoot "apps\browser-extension\public\rules.pack"),
    (Join-Path $repoRoot "apps\android\app\src\main\assets\rules.pack"),
    (Join-Path $repoRoot "apps\desktop\public\rules.pack"),
    (Join-Path $repoRoot "apps\ios\Phishtra\rules.pack")
)

foreach ($dest in $destinations) {
    $dir = Split-Path $dest -Parent
    if (!(Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    Copy-Item -Path $distPack -Destination $dest -Force
    Write-Host "  [OK] Distributed to $dest" -ForegroundColor Green
}

Write-Host "[Phishtra Rulepacks] 100% distribution complete across all target ecosystems." -ForegroundColor Green
