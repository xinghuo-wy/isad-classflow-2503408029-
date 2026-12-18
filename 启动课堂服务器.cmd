@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting ClassFlow classroom server...
echo Keep this window open while class is running. Press Ctrl+C to stop.
node server\classroom-server.js
echo.
pause
