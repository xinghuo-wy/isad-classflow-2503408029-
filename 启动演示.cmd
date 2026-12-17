@echo off
setlocal
cd /d "%~dp0"
rem Silent launch: hidden background server + auto-open browser.
rem The console window closes immediately (no window stays on screen).
wscript //nologo "%~dp0tools\hide-run.js"
if errorlevel 1 (
  echo.
  echo Launch failed. Try double-clicking demo.html instead, or run tools\serve.ps1 manually.
  pause
)
endlocal
