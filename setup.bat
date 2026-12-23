@echo off
rem One-time setup: installs everything PMIS needs inside this folder and creates the demo data.
title PMIS Smart Allocation - setup
cd /d "%~dp0"

set PY=
py -3.11 --version >nul 2>nul && set PY=py -3.11
if not defined PY python -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>nul && set PY=python
if not defined PY (
  echo Python 3.11 or newer was not found. Install it from https://www.python.org and run this again.
  goto :failed
)
node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)" >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.18 or newer was not found. Install it from https://nodejs.org and run this again.
  goto :failed
)

echo.
echo [1/4] Python packages ^(the longest step: several minutes on the first run^)
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
if errorlevel 1 goto :failed
.venv\Scripts\python -m pip install --disable-pip-version-check -q -r requirements.txt
if errorlevel 1 goto :failed

echo [2/4] Web packages
call npm ci --no-audit --no-fund
if errorlevel 1 goto :failed

echo [3/4] Building the web app
call npm run build
if errorlevel 1 goto :failed

echo [4/4] Demo data
if exist data\demo.db (
  echo The demo database already exists, so it was kept.
) else (
  .venv\Scripts\python tools\seed_demo.py
  if errorlevel 1 goto :failed
)

echo.
echo Setup finished. Double-click start-demo.bat to open the app.
if not "%~1"=="nopause" pause
exit /b 0

:failed
echo.
echo Setup did not finish. Read the message above, fix it, then run setup.bat again.
if not "%~1"=="nopause" pause
exit /b 1
