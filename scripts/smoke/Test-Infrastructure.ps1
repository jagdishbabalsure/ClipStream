param(
    [string] $FrontendUrl = 'http://127.0.0.1:4173'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path

Push-Location $root
try {
    $health = Invoke-RestMethod -Uri "$FrontendUrl/api/status" -TimeoutSec 10
    if ($health.status -ne 'UP') { throw 'Gateway health check through the frontend proxy failed.' }
    Write-Output 'Frontend proxy -> API gateway: UP'

    $services = [ordered]@{
        'user-service' = 8081
        'video-service' = 8082
        'feed-service' = 8083
        'engagement-service' = 8084
        'analytics-service' = 8085
    }
    foreach ($service in $services.Keys) {
        $port = $services[$service]
        $result = docker compose exec -T $service curl --fail --silent "http://127.0.0.1:$port/actuator/health"
        if ($LASTEXITCODE -ne 0) { throw "$service failed its Actuator health check." }
        if (($result | ConvertFrom-Json).status -ne 'UP') { throw "$service is unhealthy." }
        Write-Output "${service}: UP"
    }
    $schemaCheck = 'MYSQL_PWD="$USER_DB_PASSWORD" mysql -u user_app -h 127.0.0.1 --batch --skip-column-names "$@"'
    $ownQuery = 'SELECT COUNT(*) FROM user_db.flyway_schema_history WHERE success = 1'
    $foreignQuery = 'SELECT COUNT(*) FROM video_db.flyway_schema_history'
    $migrations = docker compose exec -T mysql sh -ec $schemaCheck sh -e $ownQuery
    if ($LASTEXITCODE -ne 0 -or [int]$migrations -lt 1) { throw 'User schema migration is unavailable.' }
    $denyProbe = 'if reply=$(MYSQL_PWD="$USER_DB_PASSWORD" mysql -u user_app -h 127.0.0.1 -e "$1" 2>&1); then exit 1; fi; printf "%s" "$reply" | grep -Eq "ERROR (1044|1142)"'
    docker compose exec -T mysql sh -ec $denyProbe sh $foreignQuery
    if ($LASTEXITCODE -ne 0) { throw 'The database isolation probe did not return the expected access denial.' }
    Write-Output 'User schema migration and cross-schema denial: verified'
} finally {
    Pop-Location
}
