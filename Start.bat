@echo off
cd /d "%~dp0"
if not exist node_modules\vite call npm ci
if errorlevel 1 goto failed
call npm run dev
if not errorlevel 1 exit /b
:failed
echo Check Node.js, npm and port 8765.
pause
