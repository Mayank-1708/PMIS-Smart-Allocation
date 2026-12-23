@echo off
rem Starts PMIS at http://localhost:5070 with your own, empty database (database.db).
rem start-demo.bat uses this file too, with the demo database.
title PMIS Smart Allocation
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe goto :nosetup
if not exist web\dist\index.html goto :nosetup
if not defined PMIS_DB set PMIS_DB=%~dp0database.db
for %%F in ("%PMIS_DB%") do set DB_FILE=%%~nxF

rem Is a copy already running on port 5070?
curl -s -m 2 -o nul http://127.0.0.1:5070/api/health
if not errorlevel 1 (
  curl -s -m 2 http://127.0.0.1:5070/api/health | findstr /c:"\"%DB_FILE%\"" >nul
  if not errorlevel 1 (
    echo PMIS is already running - opening http://localhost:5070
    start "" http://localhost:5070
    exit /b
  )
  echo Port 5070 is already used by another PMIS window or program.
  echo Close it first, then start this again.
  pause
  exit /b
)

if "%DB_FILE%"=="demo.db" if not exist "%PMIS_DB%" .venv\Scripts\python tools\seed_demo.py
set PORT=5070
echo Starting PMIS... the browser opens by itself when the app is ready ^(10 to 40 seconds^).
echo Keep this window open while you use the app. Close it to stop the app.
if not defined PMIS_NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{Invoke-WebRequest http://127.0.0.1:5070/api/health -UseBasicParsing -TimeoutSec 1 | Out-Null; Start-Process http://localhost:5070; break}catch{Start-Sleep -Milliseconds 500}}"
.venv\Scripts\python app.py
pause
exit /b

:nosetup
echo PMIS is not set up yet. Run setup.bat first.
pause
