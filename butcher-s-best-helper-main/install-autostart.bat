@echo off
REM ============================================================
REM  Butcher's Best Helper - Installation demarrage automatique
REM  Aucun droit administrateur requis
REM ============================================================
powershell.exe -ExecutionPolicy Bypass -File "%~dp0install-autostart.ps1"
pause
