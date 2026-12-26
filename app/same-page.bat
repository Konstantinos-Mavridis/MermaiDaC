<# : MermaiDaC page comparison - a batch launcher and a PowerShell script in one file
@echo off
setlocal
rem cmd runs these lines; PowerShell reads them as a comment and runs the rest.
set "MS_BAT=%~f0"
set "MS_ARG1=%~1"
set "MS_ARG2=%~2"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ([System.IO.File]::ReadAllText($env:MS_BAT))"
exit /b %ERRORLEVEL%
#>

# Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only
#
# Tells whether two built pages are the same, byte for byte, apart from the version of the editor.
# Then what the tests found on the one holds for the other too: the editor only shows its version.
#
#   app\same-page.bat tested.html             compares it with app\dist\MermaiDaC.html
#   app\same-page.bat tested.html new.html    compares two other pages
#
# Ends with 0 when they are the same, with 1 when they aren't, and with 2 when it can't tell.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = 'Stop'
function Stop-Comparison([string]$message) {
    Write-Host "The pages could not be compared: $message" -ForegroundColor Red
    exit 2
}
if (-not $env:MS_ARG1) { Stop-Comparison 'name the page that was tested' }
$here = (Get-Location).ProviderPath
$built = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($env:MS_BAT), 'dist\MermaiDaC.html')
$paths = @([System.IO.Path]::Combine($here, $env:MS_ARG1), $(if ($env:MS_ARG2) { [System.IO.Path]::Combine($here, $env:MS_ARG2) } else { $built }))

# The one line that has the version, as in app\src\MermaiDaC.js. Each byte is one character here.
$bytes = [System.Text.Encoding]::GetEncoding(28591)
$line = New-Object System.Text.RegularExpressions.Regex "const VERSION = '(\d+\.\d+\.\d+(?:-[\w.]+)?)';   // a release's tag must match it: v\1(?=\r?\n)"
$versions = @()
$texts = @()
foreach ($path in $paths) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { Stop-Comparison "there is no $path" }
    $text = $bytes.GetString([System.IO.File]::ReadAllBytes($path))
    $found = $line.Matches($text)
    if ($found.Count -ne 1) { Stop-Comparison "$path has $($found.Count) lines with the version, not one" }
    $versions += $found[0].Groups[1].Value
    $texts += $text.Remove($found[0].Index, $found[0].Length)
}
if ([string]::Equals($texts[0], $texts[1], [StringComparison]::Ordinal)) {
    Write-Host "The same page, apart from the version: $($versions[0]) and $($versions[1])." -ForegroundColor Green
    exit 0
}
$at = 0
$most = [Math]::Min($texts[0].Length, $texts[1].Length)
while ($at -lt $most -and $texts[0][$at] -ceq $texts[1][$at]) { $at++ }
$row = $texts[1].Substring(0, $at).Split("`n").Length
Write-Host "Not the same page: they differ from line $row on, so the tests have to run again." -ForegroundColor Red
exit 1
