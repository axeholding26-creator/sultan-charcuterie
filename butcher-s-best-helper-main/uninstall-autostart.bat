@echo off
REM ============================================================
REM  Butcher's Best Helper - Suppression demarrage automatique
REM ============================================================
powershell.exe -ExecutionPolicy Bypass -File "%~dp0uninstall-autostart.ps1"
pause
