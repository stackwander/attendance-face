$ErrorActionPreference = 'Stop'
$attendanceRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $attendanceRoot
try {
    $attendancePython = Join-Path $attendanceRoot '.venv/Scripts/python.exe'
    if (-not (Test-Path -LiteralPath $attendancePython)) {
        python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python virtual environment.' }
    }

    & $attendancePython -m pip install --disable-pip-version-check -r backend/requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the Python dependencies.' }
    & $attendancePython scripts/get-models.py
    if ($LASTEXITCODE -ne 0) { throw 'Could not download and verify the face models.' }

    npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the frontend dependencies.' }
    Write-Host 'Setup complete. Run .\scripts\start.ps1 to open ShiftLens.'
}
finally {
    Pop-Location
}
