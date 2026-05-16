@echo off
REM Configuration démarrage automatique — Butcher's Best Helper
REM Crée une tâche planifiée pour lancer les serveurs au démarrage

echo.
echo ============================================
echo 🥩 CONFIGURATION DÉMARRAGE AUTO
echo ============================================
echo.

REM Vérification droits admin
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ❌ Droits administrateur requis
    echo.
    echo Veuillez exécuter en tant qu'administrateur :
    echo 1. Clic droit sur le script
    echo 2. "Exécuter en tant qu'administrateur"
    echo.
    pause
    exit /b 1
)

echo ✅ Droits administrateur OK

set "SCRIPT_PATH=%~dp0start-simple.bat"
set "TASK_NAME=ButcherSimpleAutoStart"
set "CMD_PATH=%SystemRoot%\System32\cmd.exe"
set "TASK_RUN=%CMD_PATH% /c \"%SCRIPT_PATH%\""

echo.
echo 🗂️ Configuration de la tâche planifiée...
echo.

echo Suppression de la tâche existante si elle existe...
schtasks /delete /tn "%TASK_NAME%" /f >nul 2>&1

echo Création de la nouvelle tâche planifiée...
schtasks /create /tn "%TASK_NAME%" /tr "%TASK_RUN%" /sc onlogon /rl highest /f

if errorlevel 1 (
    echo ❌ Erreur création tâche planifiée
    echo Commande utilisée : schtasks /create /tn "%TASK_NAME%" /tr "%TASK_RUN%" /sc onlogon /rl highest /f
    pause
    exit /b 1
)

echo ✅ Tâche planifiée créée !
echo.
echo 📋 Détails :
echo    Nom: %TASK_NAME%
echo    Script: %SCRIPT_PATH%
echo    Déclencheur: Au démarrage de session
echo.

REM Test immédiat
echo 🚀 Test du démarrage...
call "%SCRIPT_PATH%"

echo.
echo 🎉 Configuration terminée !
echo.
echo L'application se lancera automatiquement à chaque démarrage.
echo.
echo Pour désactiver: schtasks /delete /tn "%TASK_NAME%" /f
echo.
pause