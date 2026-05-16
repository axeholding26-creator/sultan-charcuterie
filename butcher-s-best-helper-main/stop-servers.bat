@echo off
REM ============================================================
REM  Butcher's Best Helper - Arret des serveurs
REM  Backend  port 8787 / Frontend port 8080
REM ============================================================

echo.
echo ============================================================
echo  Butcher's Best Helper - Arret des serveurs
echo ============================================================
echo.

echo  Arret des processus Node.js...
taskkill /f /im node.exe >nul 2>&1

REM Liberer les ports 8080 et 8787 si bloques
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8787 " ^| findstr "LISTENING"') do (
    taskkill /f /pid %%p >nul 2>&1
)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8080 " ^| findstr "LISTENING"') do (
    taskkill /f /pid %%p >nul 2>&1
)

echo  [OK] Serveurs arretes.
echo.
echo  Pour relancer :
echo     Backend  : cd backend ^&^& npm run dev
echo     Frontend : npm run dev
echo.
pause
