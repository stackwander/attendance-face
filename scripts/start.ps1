param([switch]$Development)

$ErrorActionPreference = 'Stop'
$attendanceRoot = Split-Path -Parent $PSScriptRoot
$attendancePython = Join-Path $attendanceRoot '.venv/Scripts/python.exe'
$attendanceApi = $null
$attendanceTelemetry = $env:NEXT_TELEMETRY_DISABLED
$env:NEXT_TELEMETRY_DISABLED = '1'
Push-Location -LiteralPath $attendanceRoot
try {
    if (-not (Test-Path -LiteralPath $attendancePython) -or -not (Test-Path -LiteralPath 'node_modules/next')) {
        throw 'Run .\scripts\setup.ps1 first.'
    }
    $attendancePort = $env:ATTENDANCE_API_PORT
    if (-not $attendancePort) { $attendancePort = '8000' }
    if ($attendancePort -notmatch '^\d{1,5}$' -or [int]$attendancePort -lt 1 -or [int]$attendancePort -gt 65535) {
        throw 'ATTENDANCE_API_PORT must be a valid TCP port.'
    }

    $attendanceSocket = [System.Net.Sockets.TcpClient]::new()
    $attendancePortInUse = $false
    try {
        $attendanceSocket.Connect('127.0.0.1', [int]$attendancePort)
        $attendancePortInUse = $true
    }
    catch { }
    finally {
        $attendanceSocket.Dispose()
    }
    if ($attendancePortInUse) {
        throw "Port $attendancePort is already in use. Stop the existing service before starting ShiftLens."
    }

    if (-not $Development -and ($env:ATTENDANCE_API_PORT -or -not (Test-Path -LiteralPath '.next/BUILD_ID'))) {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Could not build the frontend.' }
    }

    $attendanceApi = Start-Process -FilePath $attendancePython -WorkingDirectory $attendanceRoot -WindowStyle Hidden -PassThru -ArgumentList @(
        '-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', $attendancePort,
        '--timeout-graceful-shutdown', '4', '--no-access-log'
    )
    $attendanceReady = $false
    for ($attempt = 0; $attempt -lt 20 -and -not $attendanceApi.HasExited; $attempt++) {
        try {
            $attendanceHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$attendancePort/api/health" -TimeoutSec 1
            $attendanceReady = $null -ne $attendanceHealth.timezone
            if ($attendanceReady) { break }
        }
        catch {
            Start-Sleep -Milliseconds 250
        }
    }
    if (-not $attendanceReady -or $attendanceApi.HasExited) {
        throw "The API failed to start on port $attendancePort. Check the port and config.toml."
    }

    Write-Host 'Open http://127.0.0.1:3000 in your browser. Press Ctrl+C here to stop ShiftLens.'
    if ($Development) { npm run dev }
    else { npm run start }
    if ($LASTEXITCODE -ne 0) { throw 'The Next.js server exited with an error.' }
}
finally {
    if ($attendanceApi -and -not $attendanceApi.HasExited) {
        taskkill.exe /PID $attendanceApi.Id /T /F | Out-Null
    }
    $env:NEXT_TELEMETRY_DISABLED = $attendanceTelemetry
    Pop-Location
}
