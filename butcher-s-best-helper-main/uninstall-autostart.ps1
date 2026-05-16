# ============================================================
#  Butcher's Best Helper - Suppression demarrage automatique
# ============================================================

$startupDir = [System.Environment]::GetFolderPath("Startup")
$lnkPath    = Join-Path $startupDir "BoucherieServeurs.lnk"

Write-Host ""
Write-Host "============================================================"
Write-Host " Butcher's Best Helper - Suppression demarrage auto"
Write-Host "============================================================"
Write-Host ""

if (Test-Path $lnkPath) {
    Remove-Item $lnkPath -Force
    Write-Host " [OK] Demarrage automatique desactive." -ForegroundColor Green
} else {
    Write-Host " Le demarrage automatique n'etait pas configure."
}

# Supprimer aussi l'ancienne tache planifiee si elle existait
schtasks /delete /tn "BoucherieServeurs" /f 2>$null | Out-Null

Write-Host ""
Write-Host " Les serveurs ne demarreront plus automatiquement."
Write-Host ""
