param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-zA-Z0-9_]{3,24}$')]
    [string] $Username
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $root
try {
    $name = $Username.ToLowerInvariant()
    $shell = 'MYSQL_PWD="$USER_DB_PASSWORD" mysql -u user_app -h 127.0.0.1 --batch --skip-column-names "$@"'
    $result = docker compose exec -T mysql sh -ec $shell sh -e "UPDATE user_db.users SET role='ADMIN' WHERE username='$name' AND status='ACTIVE'; SELECT role FROM user_db.users WHERE username='$name' AND status='ACTIVE';"
    if ($LASTEXITCODE -ne 0 -or $result -ne 'ADMIN') {
        throw 'An active account with that username is required.'
    }
    Write-Output "Administrator access granted to @$name. Sign out and sign back in to refresh the account role."
} finally {
    Pop-Location
}
