@echo off
setlocal
rem Stop the hidden ClassFlow demo server (one of ports 8765 / 8766 / 8767 / 8780 / 8899).
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports=8765,8766,8767,8780,8899; $pids=Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort } | Select-Object -ExpandProperty OwningProcess -Unique; if ($pids) { $pids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Write-Host 'ClassFlow demo server stopped.' } else { Write-Host 'ClassFlow demo server is not running.' }"
timeout /t 2 >nul
endlocal
