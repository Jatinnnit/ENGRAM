@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(process.versions.node.split('.')[0] === '24' ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 with npm from https://nodejs.org/ and reopen Desktop.bat.
  pause
  exit /b 1
)
if not exist "node_modules\electron\package.json" goto install
if not exist "node_modules\vite\bin\vite.js" goto install
goto launch

:install
echo Installing ENGRAM desktop dependencies. Internet access is needed on first launch.
call npm.cmd ci --include=dev
if errorlevel 1 goto failed

:launch
call npm.cmd run desktop
if not errorlevel 1 exit /b 0

:failed
echo Check the error above. After updating ENGRAM, run npm ci --include=dev and try again.
pause
exit /b 1
