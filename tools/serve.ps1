# ClassFlow demo static server (zero dependency, Windows PowerShell 5.1+)
# Uses System.Net.Sockets.TcpListener so it needs no admin rights and no URL ACL.
# Serves the repository root over http://127.0.0.1:<port>/ and opens the demo page.

$ErrorActionPreference = "Stop"

# repo root = parent folder of this script's folder
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not (Test-Path (Join-Path $Root "demo.html"))) {
  Write-Host "ERROR: demo.html not found under $Root" -ForegroundColor Red
  Read-Host "Press Enter to exit"
  exit 1
}

$Mime = @{
  ".html" = "text/html; charset=utf-8"
  ".htm"  = "text/html; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".md"   = "text/plain; charset=utf-8"
  ".txt"  = "text/plain; charset=utf-8"
  ".csv"  = "text/csv; charset=utf-8"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".gif"  = "image/gif"
  ".svg"  = "image/svg+xml"
  ".webp" = "image/webp"
  ".ico"  = "image/x-icon"
  ".docx" = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ".pdf"  = "application/pdf"
  ".woff" = "font/woff"
  ".woff2"= "font/woff2"
}

function Get-FreePort {
  param([int[]]$Candidates)
  foreach ($p in $Candidates) {
    $l = $null
    try {
      $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
      $l.Start(); $l.Stop(); return $p
    } catch {
      if ($l) { try { $l.Stop() } catch {} }
    }
  }
  throw "no free port"
}

function Send-Bytes {
  param($Stream, [byte[]]$Bytes, [string]$Status, [string]$Type, [long]$Length)
  $head = "HTTP/1.1 $Status`r`nContent-Type: $Type`r`nContent-Length: $Length`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
  $Stream.Write($hb, 0, $hb.Length)
  if ($Bytes -and $Bytes.Length -gt 0) { $Stream.Write($Bytes, 0, $Bytes.Length) }
  $Stream.Flush()
}

$port = Get-FreePort -Candidates @(8765, 8766, 8767, 8780, 8899)
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
$url = "http://127.0.0.1:$port/demo.html"

Write-Host ""
Write-Host "  ClassFlow demo server is running" -ForegroundColor Green
Write-Host "  Root : $Root"
Write-Host "  URL  : $url" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Close this window to stop the server." -ForegroundColor DarkGray
Write-Host ""
Start-Process $url

while ($true) {
  $client = $null
  try {
    $client = $listener.AcceptTcpClient()
    $stream = $client.GetStream()
    $stream.ReadTimeout = 5000

    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 8192, $true)
    $requestLine = $reader.ReadLine()
    if (-not $requestLine) { $client.Close(); continue }
    # drain headers
    while ($true) {
      $line = $reader.ReadLine()
      if ($null -eq $line -or $line -eq "") { break }
    }

    $parts = $requestLine.Split(" ")
    $rawPath = "/"
    if ($parts.Length -ge 2) { $rawPath = $parts[1] }
    $rawPath = $rawPath.Split("?")[0]
    $decoded = [System.Uri]::UnescapeDataString($rawPath)
    if ($decoded -eq "/" -or $decoded -eq "") { $decoded = "/demo.html" }

    $relative = $decoded.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
    $full = [System.IO.Path]::GetFullPath((Join-Path $Root $relative))
    $rootFull = [System.IO.Path]::GetFullPath($Root)

    if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      Send-Bytes -Stream $stream -Bytes ([System.Text.Encoding]::UTF8.GetBytes("403 forbidden")) -Status "403 Forbidden" -Type "text/plain; charset=utf-8" -Length 13
      $client.Close(); continue
    }
    if (-not (Test-Path $full -PathType Leaf)) {
      $msg = [System.Text.Encoding]::UTF8.GetBytes("404 not found: $decoded")
      Send-Bytes -Stream $stream -Bytes $msg -Status "404 Not Found" -Type "text/plain; charset=utf-8" -Length $msg.Length
      $client.Close(); continue
    }

    $ext = [System.IO.Path]::GetExtension($full).ToLower()
    $type = "application/octet-stream"
    if ($Mime.ContainsKey($ext)) { $type = $Mime[$ext] }
    $bytes = [System.IO.File]::ReadAllBytes($full)
    Send-Bytes -Stream $stream -Bytes $bytes -Status "200 OK" -Type $type -Length $bytes.Length
    $client.Close()
  } catch {
    if ($client) { try { $client.Close() } catch {} }
    Start-Sleep -Milliseconds 20
  }
}
