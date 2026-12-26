<# : batch launcher; the PowerShell server follows the end of this comment block
@echo off
setlocal
rem Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only
rem Serves this folder over http://localhost and opens MermaiDaC.
rem Only needed to work on the files in app\src\; app\build-MermaiDaC.bat makes a page that needs no server.
rem Usage:  MermaiDaC.bat [-Port 8765] [-NoBrowser]
rem Without -Port it takes the first free port from 8765 on; with -Port, that one or none.
set "MS_SELF=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "& ([ScriptBlock]::Create([IO.File]::ReadAllText($env:MS_SELF))) %*"
exit /b %ERRORLEVEL%
#>

param(
  [int]$Port = 8765,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Split-Path -Parent $env:MS_SELF)).TrimEnd('\') + '\'
$startPage = 'app/src/MermaiDaC.html'

$types = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.map'  = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
  '.ttf'  = 'font/ttf'
  '.pdf'  = 'application/pdf'
  '.mmd'  = 'text/plain; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
  '.md'   = 'text/markdown; charset=utf-8'
}

# The preview tool names a free port in $env:PORT when the configured one is taken.
$exact = $PSBoundParameters.ContainsKey('Port')
if ($env:PORT -match '^\d+$') { $Port = [int]$env:PORT; $exact = $true }

# A port that was asked for is used as it is: the caller will look for the page there.
# Otherwise take the next free one if something else already holds the default.
$listener = $null
$last = if ($exact) { $Port } else { $Port + 19 }
for ($p = $Port; $p -le $last; $p++) {
  $candidate = New-Object System.Net.HttpListener
  $candidate.Prefixes.Add("http://localhost:$p/")
  try { $candidate.Start(); $listener = $candidate; $Port = $p; break }
  catch { $candidate.Close() }
}
if (-not $listener) {
  $message = if ($exact) { "Port $Port is already in use." } else { "No free port between $Port and $last." }
  Write-Host $message -ForegroundColor Red
  # Keep a double-clicked window open so this can be read; scripts pass -NoBrowser.
  if (-not $NoBrowser) { & cmd.exe /c pause }
  exit 1
}

$url = "http://localhost:$Port/$startPage"
Write-Host ''
Write-Host "  MermaiDaC  ->  $url" -ForegroundColor Cyan
Write-Host "  Serving $root"
Write-Host '  Close this window or press Ctrl+C to stop.'
Write-Host ''
if (-not $NoBrowser) { Start-Process $url }

function Send-Bytes($res, [int]$status, [string]$type, [byte[]]$bytes) {
  $res.StatusCode = $status
  $res.ContentType = $type
  $res.Headers['Cache-Control'] = 'no-store'
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}

try {
  while ($listener.IsListening) {
    # Poll the async accept so Ctrl+C can stop the loop between requests.
    $pending = $listener.GetContextAsync()
    while (-not $pending.AsyncWaitHandle.WaitOne(250)) { }
    $ctx = $pending.GetAwaiter().GetResult()
    $req = $ctx.Request
    $res = $ctx.Response
    try {
      $rel = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
      if ($rel -eq '') { $res.Redirect("/$startPage"); continue }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
      if ((Test-Path -LiteralPath $full -PathType Container)) { $full = Join-Path $full 'index.html' }
      # Stay inside this folder, and keep dot-folders such as .claude private.
      $inside = $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
      $hidden = $inside -and ($full.Substring($root.Length) -split '[\\/]' | Where-Object { $_.StartsWith('.') })
      if (-not $inside -or $hidden -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
        Send-Bytes $res 404 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('Not found'))
      } else {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        $type = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
        Send-Bytes $res 200 $type ([System.IO.File]::ReadAllBytes($full))
      }
      Write-Host ("{0}  {1} /{2}" -f $res.StatusCode, $req.HttpMethod, $rel) -ForegroundColor DarkGray
    } catch {
      Write-Host "error: $_" -ForegroundColor Red
    } finally {
      try { $res.Close() } catch { }
    }
  }
} finally {
  $listener.Close()
}
