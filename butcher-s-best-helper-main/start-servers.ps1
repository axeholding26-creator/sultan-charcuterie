# ============================================================
#  Butcher's Best Helper - Demarrage automatique des serveurs
#  Frontend : npm run dev  -> http://localhost:8080
#  Backend  : npm run dev  -> http://localhost:8787
# ============================================================

$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition

# -- Dossier de logs ------------------------------------------
$logDir = Join-Path $root "logs"
if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir | Out-Null
}

$backendLog  = Join-Path $logDir "backend.log"
$frontendLog = Join-Path $logDir "frontend.log"

$ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
Add-Content -Path $backendLog  -Value "`n=== Demarrage $ts ==="
Add-Content -Path $frontendLog -Value "`n=== Demarrage $ts ==="

# -- Demarrage du Backend (port 8787) -------------------------
Add-Content -Path $backendLog -Value "[INFO] Lancement backend port 8787..."
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c cd /d `"$root\backend`" && npm run dev >> `"$backendLog`" 2>&1" `
    -WindowStyle Hidden

# Attendre que le backend soit pret
Start-Sleep -Seconds 5

# -- Demarrage du Frontend (port 8080) ------------------------
Add-Content -Path $frontendLog -Value "[INFO] Lancement frontend port 8080..."
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c cd /d `"$root`" && npm run dev >> `"$frontendLog`" 2>&1" `
    -WindowStyle Hidden

# Attendre que le frontend soit pret, puis ouvrir le navigateur
Start-Sleep -Seconds 8
Add-Content -Path $frontendLog -Value "[INFO] Ouverture navigateur http://localhost:8080"
Start-Process "http://localhost:8080"
