# Script de test rapide — Butcher's Best Helper
# Teste le démarrage des applications sans configuration automatique

Write-Host "🧪 Test rapide — Butcher's Best Helper" -ForegroundColor Green
Write-Host "=====================================" -ForegroundColor Green

# Vérifier que nous sommes dans le bon répertoire
if (!(Test-Path "package.json")) {
    Write-Host "❌ Erreur: Ce script doit être exécuté depuis la racine du projet" -ForegroundColor Red
    exit 1
}

# Vérifier PM2
try {
    $pm2Version = pm2 --version 2>$null
    Write-Host "✅ PM2 détecté: $pm2Version" -ForegroundColor Green
} catch {
    Write-Host "❌ PM2 n'est pas installé. Lancez d'abord setup-server.bat" -ForegroundColor Red
    exit 1
}

Write-Host "📦 Démarrage des applications..." -ForegroundColor Yellow
pm2 start ecosystem.config.json --env production

Write-Host "⏳ Attente du démarrage..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

Write-Host "📊 Statut des applications:" -ForegroundColor Yellow
pm2 list

Write-Host ""
Write-Host "✅ Test terminé!" -ForegroundColor Green
Write-Host ""
Write-Host "🌐 Applications accessibles sur:" -ForegroundColor Cyan
Write-Host "   • Frontend: http://localhost" -ForegroundColor White
Write-Host "   • API:      http://localhost/api/v1" -ForegroundColor White
Write-Host ""
Write-Host "💡 Commandes de gestion:" -ForegroundColor Yellow
Write-Host "   • Arrêter:    pm2 stop all" -ForegroundColor White
Write-Host "   • Logs:       pm2 logs" -ForegroundColor White