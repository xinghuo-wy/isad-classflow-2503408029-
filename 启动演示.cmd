@echo off
setlocal
cd /d "%~dp0"
rem Silent launch: start the local server in a hidden PowerShell window.
rem The console window closes immediately; the browser opens automatically.
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\serve.ps1"
endlocal
