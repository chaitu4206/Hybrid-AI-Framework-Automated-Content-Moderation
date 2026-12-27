# One-click local launcher for Hybrid AI Content Moderation Platform
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Python = "C:\Users\chait\anaconda3\envs\hybrid-ai\python.exe"
if (-not (Test-Path $Python)) {
    $Python = "python"
}

$env:DATABASE_URL = "sqlite:///./moderation_local.db"

Write-Host "Ensuring local database is initialized and seeded..." -ForegroundColor Cyan
Set-Location $Root
& $Python scripts/seed_sample_reports.py

Write-Host "Starting FastAPI backend on http://localhost:8000 ..." -ForegroundColor Green
$BackendProc = Start-Process -FilePath $Python -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000" -WorkingDirectory $Root -PassThru

Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Green
Set-Location (Join-Path $Root "frontend")
try {
    npm run dev
} finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "Stopping FastAPI backend..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force
    }
}
