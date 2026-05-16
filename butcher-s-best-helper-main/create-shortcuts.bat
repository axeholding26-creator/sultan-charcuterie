@echo off
REM Création de raccourcis desktop — Butcher's Best Helper

echo.
echo ============================================
echo 🥩 CRÉATION RACCOURCIS DESKTOP
echo ============================================
echo.

set "DESKTOP=%USERPROFILE%\Desktop"
set "SCRIPT_DIR=%~dp0"

echo 📁 Création des raccourcis sur le bureau...
echo.

REM Raccourci pour le développement
echo Création du raccourci "Démarrer Dev"...
powershell "$s=(New-Object -COM WScript.Shell).CreateShortcut('%DESKTOP%\Butcher Dev.lnk');$s.TargetPath='%SCRIPT_DIR%start-dev.bat';$s.WorkingDirectory='%SCRIPT_DIR%';$s.Description='Démarrer Butcher''s Best Helper en mode développement';$s.Save()"

REM Raccourci pour la production
echo Création du raccourci "Démarrer Prod"...
powershell "$s=(New-Object -COM WScript.Shell).CreateShortcut('%DESKTOP%\Butcher Prod.lnk');$s.TargetPath='%SCRIPT_DIR%start-prod.bat';$s.WorkingDirectory='%SCRIPT_DIR%';$s.Description='Démarrer Butcher''s Best Helper en mode production';$s.Save()"

REM Raccourci pour l'installation
echo Création du raccourci "Installer Serveur"...
powershell "$s=(New-Object -COM WScript.Shell).CreateShortcut('%DESKTOP%\Installer Butcher.lnk');$s.TargetPath='%SCRIPT_DIR%setup-server.bat';$s.WorkingDirectory='%SCRIPT_DIR%';$s.Description='Installer et configurer le serveur Butcher''s Best Helper';$s.Save()"

echo.
echo ✅ Raccourcis créés avec succès !
echo.
echo Vous trouverez sur votre bureau :
echo 🟢 Butcher Dev.lnk      - Démarrage développement
echo 🟠 Butcher Prod.lnk      - Démarrage production  
echo 🔧 Installer Butcher.lnk - Installation complète
echo.
pause