@echo off
setlocal
cd /d "%~dp0"
echo Starting ClassFlow demo server (no Python / Node required)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 (
  echo.
  echo If PowerShell is blocked, just double-click demo.html instead.
  pause
)
endlocal
