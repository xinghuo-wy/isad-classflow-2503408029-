# ClassFlow demo static server (zero dependency, Windows PowerShell 5.1+)
# - Serves the repository root over http://127.0.0.1:<port>/
# - Provides a tiny local write API so the page can save records without any
#   directory picker:  GET /api/ping, POST /api/write, GET /api/read
# - Uses System.Net.Sockets.TcpListener: no admin rights, no URL ACL.

$ErrorActionPreference = "Stop"

# Stop a previous hidden instance on the candidate ports (avoids stale server / port drift).
$cfPorts = 8765, 8766, 8767, 8780, 8899
try {
  Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $cfPorts -contains $_.LocalPort } |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 300
} catch { }

# Hide this console window (best effort; any failure is ignored).
try {
  Add-Type -Namespace CFNative -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
'@ -ErrorAction Stop
  $cfHwnd = [CFNative.Win]::GetConsoleWindow()
  if ($cfHwnd -ne [IntPtr]::Zero) { [CFNative.Win]::ShowWindow($cfHwnd, 0) | Out-Null }
} catch { }


$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not (Test-Path (Join-Path $Root "demo.html"))) {
  Write-Host "ERROR: demo.html not found under $Root" -ForegroundColor Red
  Start-Sleep -Seconds 3
  exit 1
}

$Mime = @{
  ".html"="text/html; charset=utf-8"; ".htm"="text/html; charset=utf-8"
  ".js"="application/javascript; charset=utf-8"; ".css"="text/css; charset=utf-8"
  ".json"="application/json; charset=utf-8"; ".md"="text/plain; charset=utf-8"
  ".txt"="text/plain; charset=utf-8"; ".csv"="text/csv; charset=utf-8"
  ".jpg"="image/jpeg"; ".jpeg"="image/jpeg"; ".png"="image/png"; ".gif"="image/gif"
  ".svg"="image/svg+xml"; ".webp"="image/webp"; ".ico"="image/x-icon"
  ".docx"="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ".pdf"="application/pdf"; ".woff"="font/woff"; ".woff2"="font/woff2"
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-FreePort {
  param([int[]]$Candidates)
  foreach ($p in $Candidates) {
    $l = $null
    try {
      $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
      $l.Start(); $l.Stop(); return $p
    } catch { if ($l) { try { $l.Stop() } catch {} } }
  }
  throw "no free port"
}

function Send-Response {
  param($Stream, [byte[]]$Bytes, [string]$Status, [string]$Type, [int]$Length)
  $head = "HTTP/1.1 $Status`r`nContent-Type: $Type`r`nContent-Length: $Length`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
  $Stream.Write($hb, 0, $hb.Length)
  if ($Bytes -and $Bytes.Length -gt 0) { $Stream.Write($Bytes, 0, $Bytes.Length) }
  $Stream.Flush()
}

function Send-Json {
  param($Stream, $Object, [string]$Status)
  $json = ($Object | ConvertTo-Json -Depth 8 -Compress)
  $bytes = $Utf8NoBom.GetBytes($json)
  Send-Response -Stream $Stream -Bytes $bytes -Status $Status -Type "application/json; charset=utf-8" -Length $bytes.Length
}

function Resolve-SafePath {
  param([string]$Rel)
  $clean = $Rel.Replace("..", "").TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
  $full = [System.IO.Path]::GetFullPath((Join-Path $Root $clean))
  $rootFull = [System.IO.Path]::GetFullPath($Root)
  if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
  return $full
}

$port = Get-FreePort -Candidates @(8765, 8766, 8767, 8780, 8899)
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
$url = "http://127.0.0.1:$port/demo.html"

Write-Host ""
Write-Host "  ClassFlow demo server is running" -ForegroundColor Green
Write-Host "  Root : $Root"
Write-Host "  URL  : $url" -ForegroundColor Cyan
Write-Host "  Write API enabled: records are saved into the repository folder." -ForegroundColor DarkGray
Write-Host ""
Write-Host "  Close this window to stop the server." -ForegroundColor DarkGray
Write-Host ""
Start-Process $url

while ($true) {
  $client = $null
  try {
    $client = $listener.AcceptTcpClient()
    $stream = $client.GetStream()
    $stream.ReadTimeout = 8000

    # Read the head byte by byte so the body stays in the stream
    # (a StreamReader would buffer part of the body and break POST handling).
    $ms = New-Object System.IO.MemoryStream
    $one = New-Object byte[] 1
    while ($true) {
      $n = $stream.Read($one, 0, 1)
      if ($n -le 0) { break }
      $ms.WriteByte($one[0])
      $L = [int]$ms.Length
      if ($L -ge 4) {
        $arr = $ms.GetBuffer()
        if ($arr[$L-4] -eq 13 -and $arr[$L-3] -eq 10 -and $arr[$L-2] -eq 13 -and $arr[$L-1] -eq 10) { break }
      }
    }
    if ($ms.Length -eq 0) { $client.Close(); continue }
    $headText = [System.Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, [int]$ms.Length)
    $lines = $headText -split "`r`n"
    $requestLine = $lines[0]
    $headers = @{}
    for ($i = 1; $i -lt $lines.Length; $i++) {
      $line = $lines[$i]
      if (-not $line) { continue }
      $idx = $line.IndexOf(":")
      if ($idx -gt 0) {
        $k = $line.Substring(0, $idx).Trim().ToLower()
        $v = $line.Substring($idx + 1).Trim()
        $headers[$k] = $v
      }
    }

    $parts = $requestLine.Split(" ")
    $method = "GET"
    $rawPath = "/"
    if ($parts.Length -ge 2) { $method = $parts[0].ToUpper(); $rawPath = $parts[1] }
    $rawPath = $rawPath.Split("?")[0]
    $query = ""
    if ($parts.Length -ge 2 -and $parts[1].Contains("?")) { $query = $parts[1].Substring($parts[1].IndexOf("?") + 1) }
    $decoded = [System.Uri]::UnescapeDataString($rawPath)

    # ---- local write API ----
    if ($decoded -eq "/api/ping") {
      Send-Json -Stream $stream -Object @{ ok = $true; write = $true; root = $Root } -Status "200 OK"
      $client.Close(); continue
    }

    if ($decoded -eq "/api/read" -and $method -eq "GET") {
      $target = ""
      foreach ($pair in $query.Split("&")) {
        if ($pair.StartsWith("path=")) { $target = [System.Uri]::UnescapeDataString($pair.Substring(5)) }
      }
      $safe = Resolve-SafePath -Rel $target
      if (-not $safe -or -not (Test-Path $safe -PathType Leaf)) {
        Send-Response -Stream $stream -Bytes ([System.Text.Encoding]::UTF8.GetBytes("")) -Status "200 OK" -Type "text/plain; charset=utf-8" -Length 0
      } else {
        $bytes = $Utf8NoBom.GetBytes([System.IO.File]::ReadAllText($safe))
        Send-Response -Stream $stream -Bytes $bytes -Status "200 OK" -Type "text/plain; charset=utf-8" -Length $bytes.Length
      }
      $client.Close(); continue
    }

    if ($decoded -eq "/api/write" -and $method -eq "POST") {
      $length = 0
      if ($headers.ContainsKey("content-length")) { $length = [int]$headers["content-length"] }
      $buf = New-Object byte[] $length
      $read = 0
      while ($read -lt $length) {
        $n = $stream.Read($buf, $read, $length - $read)
        if ($n -le 0) { break }
        $read += $n
      }
      $body = $Utf8NoBom.GetString($buf, 0, $read)
      $count = 0
      $failed = @()
      try {
        $payload = $body | ConvertFrom-Json
        $folder = [string]$payload.folder
        foreach ($prop in $payload.files.PSObject.Properties) {
          $rel = [string]$prop.Name
          if ($folder) { $rel = $folder + "/" + $rel }
          $safe = Resolve-SafePath -Rel $rel
          if (-not $safe) { $failed += $prop.Name; continue }
          $dir = [System.IO.Path]::GetDirectoryName($safe)
          if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
          # { "__b64": "..." } 表示二进制（xlsx 等），否则按 UTF-8 文本写
          if ($prop.Value -is [System.Management.Automation.PSCustomObject] -and $prop.Value.PSObject.Properties.Name -contains "__b64") {
            $bytes = [System.Convert]::FromBase64String([string]$prop.Value.__b64)
            [System.IO.File]::WriteAllBytes($safe, $bytes)
          } else {
            [System.IO.File]::WriteAllText($safe, [string]$prop.Value, $Utf8NoBom)
          }
          $count++
        }
        Send-Json -Stream $stream -Object @{ ok = $true; count = $count; failed = $failed; folder = $folder } -Status "200 OK"
      } catch {
        Send-Json -Stream $stream -Object @{ ok = $false; error = $_.Exception.Message } -Status "400 Bad Request"
      }
      $client.Close(); continue
    }

    # ---- static files ----
    if ($decoded -eq "/" -or $decoded -eq "") { $decoded = "/demo.html" }
    $relative = $decoded.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
    $full = [System.IO.Path]::GetFullPath((Join-Path $Root $relative))
    $rootFull = [System.IO.Path]::GetFullPath($Root)

    if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      Send-Response -Stream $stream -Bytes ([System.Text.Encoding]::UTF8.GetBytes("403 forbidden")) -Status "403 Forbidden" -Type "text/plain; charset=utf-8" -Length 13
      $client.Close(); continue
    }
    if (-not (Test-Path $full -PathType Leaf)) {
      $msg = [System.Text.Encoding]::UTF8.GetBytes("404 not found: $decoded")
      Send-Response -Stream $stream -Bytes $msg -Status "404 Not Found" -Type "text/plain; charset=utf-8" -Length $msg.Length
      $client.Close(); continue
    }

    $ext = [System.IO.Path]::GetExtension($full).ToLower()
    $type = "application/octet-stream"
    if ($Mime.ContainsKey($ext)) { $type = $Mime[$ext] }
    $bytes = [System.IO.File]::ReadAllBytes($full)
    Send-Response -Stream $stream -Bytes $bytes -Status "200 OK" -Type $type -Length $bytes.Length
    $client.Close()
  } catch {
    if ($client) { try { $client.Close() } catch {} }
    Start-Sleep -Milliseconds 20
  }
}
