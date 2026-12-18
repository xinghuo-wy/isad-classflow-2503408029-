@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem Prefer the bundled Node runtime (server\node\node.exe), so the classroom PC
rem does not need Node.js installed. Fall back to "node" on PATH if it is missing.
set "NODE_EXE=%~dp0server\node\node.exe"
if exist "%NODE_EXE%" goto run

where node >nul 2>nul
if not errorlevel 1 (
  set "NODE_EXE=node"
  goto run
)

echo [ClassFlow] Node.js was not found.
echo Keep the folder "server\node" (bundled node.exe) next to this script,
echo or install Node.js 18+ and make sure "node" is in PATH.
echo.
pause
exit /b 1

:run
rem Stop a previous classroom server (node.exe running classroom-server.js) so port 8080 is free.
rem Only that process is touched; if another program occupies the port, the server prints the reason below.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\stop-classroom.ps1" >nul 2>nul
echo Starting ClassFlow classroom server...
echo Keep this window open while class is running. Press Ctrl+C to stop.
"%NODE_EXE%" "%~dp0server\classroom-server.js"
echo.
pause
