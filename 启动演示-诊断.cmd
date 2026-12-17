@echo off
rem Diagnostic launcher: keeps the console window open so any error is visible.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
echo.
echo Server exited. If there was an error above, send it for troubleshooting.
pause
endlocal
