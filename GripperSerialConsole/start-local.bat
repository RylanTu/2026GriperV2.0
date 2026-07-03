@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://localhost:8765/index.html?v=20260703"
  python -m http.server 8765
  exit /b %errorlevel%
)

where py >nul 2>nul
if %errorlevel%==0 (
  start "" "http://localhost:8765/index.html?v=20260703"
  py -m http.server 8765
  exit /b %errorlevel%
)

echo Python was not found. Open index.html with Chrome or Edge instead.
pause
