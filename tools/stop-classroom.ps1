# Stop previous ClassFlow classroom server instances (node.exe running classroom-server.js)
# so that port 8080 is free before a new start. Other node.exe processes are never touched.
$ErrorActionPreference = "SilentlyContinue"
$stopped = 0
$procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'"
foreach($p in $procs){
  $cmd = [string]$p.CommandLine
  if($cmd -match 'classroom-server\.js'){
    Stop-Process -Id $p.ProcessId -Force
    $stopped++
  }
}
if($stopped -gt 0){ Start-Sleep -Milliseconds 600 }
exit 0
