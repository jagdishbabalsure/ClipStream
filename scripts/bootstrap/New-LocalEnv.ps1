$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$destination = Join-Path $root '.env'
$lines = Get-Content -LiteralPath (Join-Path $root '.env.example')
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $configured = foreach ($line in $lines) {
        if ($line -match '^[A-Z_]+PASSWORD=$') {
            $bytes = New-Object byte[] 32
            $random.GetBytes($bytes)
            $line + [BitConverter]::ToString($bytes).Replace('-', '')
        } else {
            $line
        }
    }
    New-Item -ItemType File -Path $destination -ErrorAction Stop | Out-Null
    [IO.File]::WriteAllLines($destination, [string[]]$configured)
    Write-Output 'Created .env with random local credentials.'
} finally {
    $random.Dispose()
}
