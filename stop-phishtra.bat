@echo off
title Stop Phishtra Services
echo Stopping Phishtra Frontend (5173) and Backend (8081)...

for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8081 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

echo Phishtra services stopped.
timeout /t 2 >nul
