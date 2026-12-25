@echo off
setlocal
title Phishtra Launcher

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "BACKEND_DIR=%ROOT_DIR%\backend\licensing-service"
set "FRONTEND_DIR=%ROOT_DIR%\apps\web-dashboard"
if not defined PG_LICENSING_ENVIRONMENT set "PG_LICENSING_ENVIRONMENT=development"

echo ========================================================
echo   PHISHTRA - Starting DBMS, Backend API, and Frontend
echo ========================================================
echo.

if not exist "%BACKEND_DIR%\.venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at:
    echo         %BACKEND_DIR%\.venv\Scripts\python.exe
    pause
    exit /b 1
)

echo [1/4] Verifying SQLite DBMS schema (%BACKEND_DIR%\licensing.db)...
pushd "%BACKEND_DIR%"
.venv\Scripts\python.exe -c "import asyncio; from src.database import init_db; asyncio.run(init_db()); print('      DBMS initialized and ready.')"
if errorlevel 1 (
    popd
    echo [ERROR] DBMS initialization failed.
    pause
    exit /b 1
)
popd

echo [2/4] Starting Backend Licensing and Support API on http://127.0.0.1:8081 ...
netstat -ano | findstr ":8081 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo       Backend is already listening on port 8081.
) else (
    start "Phishtra Backend API (8081)" /D "%BACKEND_DIR%" cmd /k ".venv\Scripts\python.exe -m uvicorn src.main:app --host 127.0.0.1 --port 8081"
)

echo [3/4] Starting Frontend Web Dashboard on http://127.0.0.1:5173 ...
netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo       Frontend is already listening on port 5173.
) else (
    start "Phishtra Frontend (5173)" /D "%FRONTEND_DIR%" cmd /k "npm run dev -- --host 127.0.0.1 --port 5173"
)

echo [4/4] Waiting for services to become ready...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(20); while ((Get-Date) -lt $deadline) { try { $b = Invoke-RestMethod -Uri 'http://127.0.0.1:8081/health' -TimeoutSec 2; $f = Invoke-WebRequest -Uri 'http://127.0.0.1:5173/' -UseBasicParsing -TimeoutSec 2; if ($b.status -eq 'healthy' -and $f.StatusCode -eq 200) { Write-Host '      All services are LIVE!'; exit 0 } } catch {}; Start-Sleep -Milliseconds 700 }; Write-Host '      Services are still starting up in their windows.'"

echo.
echo ========================================================
echo   Phishtra Stack Running:
echo     Frontend : http://127.0.0.1:5173/
echo     Backend  : http://127.0.0.1:8081/docs
echo     DBMS     : %BACKEND_DIR%\licensing.db
echo ========================================================
echo.
start "" "http://127.0.0.1:5173/"
pause
