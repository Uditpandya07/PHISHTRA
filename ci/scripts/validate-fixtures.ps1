$ErrorActionPreference = "Stop"

$fixtureDirs = @('test-fixtures', 'rulepacks\samples')

Write-Host "Validating JSON fixtures..."
foreach ($dir in $fixtureDirs) {
    if (Test-Path $dir) {
        Get-ChildItem -LiteralPath $dir -Recurse -Filter *.json -ErrorAction SilentlyContinue | ForEach-Object {
            try {
                Get-Content -Raw -LiteralPath $_.FullName | ConvertFrom-Json | Out-Null
                Write-Host "OK JSON $($_.FullName)"
            }
            catch {
                throw "Invalid JSON $($_.FullName): $($_.Exception.Message)"
            }
        }
    }
}

Write-Host "Validating JSONL fixtures..."
foreach ($dir in $fixtureDirs) {
    if (Test-Path $dir) {
        Get-ChildItem -LiteralPath $dir -Recurse -Filter *.jsonl -ErrorAction SilentlyContinue | ForEach-Object {
            $file = $_.FullName
            $lineNo = 0
            Get-Content -LiteralPath $file | ForEach-Object {
                $lineNo++
                if ($_.Trim().Length -gt 0) {
                    try {
                        $_ | ConvertFrom-Json | Out-Null
                    }
                    catch {
                        throw "Invalid JSONL ${file} line ${lineNo}: $($_.Exception.Message)"
                    }
                }
            }
            Write-Host "OK JSONL $file ($lineNo lines)"
        }
    }
}

Write-Host "All test fixtures validated successfully."
