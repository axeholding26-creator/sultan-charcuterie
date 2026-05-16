# ============================================================
#  Butcher's Best Helper - Installation demarrage automatique
#  Cree un raccourci dans le dossier Startup Windows.
#  Aucun droit administrateur requis.
# ============================================================

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$ps1  = Join-Path $root "start-servers.ps1"

Write-Host ""
Write-Host "============================================================"
Write-Host " Butcher's Best Helper - Configuration demarrage auto"
Write-Host "============================================================"
Write-Host ""

# Verifier que start-servers.ps1 existe
if (-not (Test-Path $ps1)) {
    Write-Host " ERREUR : start-servers.ps1 introuvable dans :" -ForegroundColor Red
    Write-Host "   $root" -ForegroundColor Red
    Write-Host ""
    exit 1
}
Write-Host " [OK] Script trouve."

# Creer le raccourci dans le dossier Startup Windows
$startupDir = [System.Environment]::GetFolderPath("Startup")
$lnkPath    = Join-Path $startupDir "BoucherieServeurs.lnk"

try {
    $wsh        = New-Object -ComObject WScript.Shell
    $sc         = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath      = "powershell.exe"
    $sc.Arguments       = "-ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ps1`""
    $sc.WorkingDirectory = $root
    $sc.WindowStyle     = 7
    $sc.Description     = "Butcher's Best Helper - Demarrage serveurs"
    $sc.Save()
    Write-Host " [OK] Raccourci cree dans le dossier Startup."
} catch {
    Write-Host " ERREUR lors de la creation du raccourci : $_" -ForegroundColor Red
    Write-Host ""
    exit 1
}

Write-Host ""
Write-Host "============================================================"
Write-Host " Demarrage automatique configure !" -ForegroundColor Green
Write-Host ""
Write-Host " A chaque connexion Windows, les serveurs demarreront"
Write-Host " automatiquement. L'application sera accessible sur :"
Write-Host ""
Write-Host "       http://localhost:8080" -ForegroundColor Cyan
Write-Host ""
Write-Host "============================================================"
Write-Host ""

$rep = Read-Host " Demarrer les serveurs maintenant ? (O/N)"
if ($rep -ieq "O") {
    Write-Host ""
    Write-Host " Demarrage en cours..."
    Start-Process powershell.exe -ArgumentList "-ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ps1`""
    Write-Host " Patientez environ 15 secondes, puis ouvrez :"
    Write-Host "       http://localhost:8080" -ForegroundColor Cyan
}

Write-Host ""
