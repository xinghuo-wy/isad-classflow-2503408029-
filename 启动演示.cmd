@echo off
setlocal
cd /d "%~dp0"
rem Launch the local server (hidden PowerShell window); the browser opens automatically.
rem If this does not start, run:  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\serve.ps1"
endlocal
