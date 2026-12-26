<# : MermaiDaC offline check - a batch launcher and a PowerShell script in one file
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
# Shows that the built page needs no connection, and writes down the evidence.
#
#   app\check-offline.bat [page] [evidence]
#       (default: app\dist\MermaiDaC.html and app\dist\MermaiDaC-offline-evidence.md)
#
# It opens the page from disk in Microsoft Edge and in Firefox, each with a new and empty profile,
# and runs the tests whose names start with "Offline:". The browsers have to send everything through
# a recorder on this computer, which writes down each place that is asked for, and answers that there
# is no connection. One test lets an image in on purpose, to show that the recorder notices.
#
# It needs both browsers, which run without a window, side by side. app\test-MermaiDaC.bat does the
# work; the Tests workflow (.github\workflows\tests.yml) puts the evidence in the summary of its run.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$app = [System.IO.Path]::GetDirectoryName($env:MS_BAT)
$here = (Get-Location).ProviderPath
$page = [System.IO.Path]::Combine($app, 'dist\MermaiDaC.html')
if ($env:MS_ARG1) { $page = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($here, $env:MS_ARG1)) }
$out = [System.IO.Path]::Combine($app, 'dist\MermaiDaC-offline-evidence.md')
if ($env:MS_ARG2) { $out = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($here, $env:MS_ARG2)) }

function Stop-Check([string]$message) {
    Write-Host "Offline check failed: $message" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path -LiteralPath $page -PathType Leaf)) { Stop-Check "there is no $page; run app\build-MermaiDaC.bat first" }
$version = [regex]::Match([System.IO.File]::ReadAllText($page, $utf8), "const VERSION = '([^']+)'").Groups[1].Value

$work = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "mermaidac-offline-$PID")
[void][System.IO.Directory]::CreateDirectory($work)
$runs = @()
$hasFailed = $false
try {
    $started = foreach ($browser in 'edge', 'firefox') {
        $env:MERMAIDAC_EVIDENCE = "$work\$browser.json"
        # The outer quotes are cmd's own.
        $process = Start-Process cmd.exe -PassThru -WindowStyle Hidden -RedirectStandardOutput "$work\$browser.txt" -RedirectStandardError "$work\$browser.err" -ArgumentList "/d /c `"`"$app\test-MermaiDaC.bat`" `"Offline:`" `"$page`" $browser`""
        [void]$process.Handle   # or its exit code is lost
        @{ browser = $browser; process = $process }
    }
    $env:MERMAIDAC_EVIDENCE = $null
    foreach ($run in $started) {
        $run.process.WaitForExit()
        Write-Host "--- $($run.browser)"
        Write-Host ([System.IO.File]::ReadAllText("$work\$($run.browser).txt").TrimEnd())
        if ($run.process.ExitCode) { $hasFailed = $true }
        if (Test-Path -LiteralPath "$work\$($run.browser).json") { $runs += [System.IO.File]::ReadAllText("$work\$($run.browser).json", $utf8) | ConvertFrom-Json }
        else { $hasFailed = $true }
    }
} finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
if ($runs.Count -ne 2) { Stop-Check 'the tests could not run in both browsers' }

# ---- The evidence, for people to read.
$names = { param($list) $some = @($list | Where-Object { $_ }); if ($some.Count) { ($some | ForEach-Object { "``$_``" }) -join ', ' } else { 'none' } }
$quiet = @($runs | ForEach-Object { $_.tests } | Where-Object { $_.expected -eq 'nothing' })
$noise = @($quiet | Where-Object { @(@($_.connections) + @($_.requests) + @($_.refused) | Where-Object { $_ }).Count })
$text = @(
    "# MermaiDaC $version without a connection: the evidence", '',
    $(if ($hasFailed) { '**Not passed.** See what failed below.' }
      else { "**Passed.** In both browsers, every diagram that has everything in its text opened, was drawn and was exported without a single request: $($quiet.Count) tests, $(($quiet | Measure-Object checks -Sum).Sum) checks, $($noise.Count) connections." }), '',
    '| | |', '| --- | --- |',
    "| Page | ``$($runs[0].page)``, opened from disk |", "| SHA-256 | ``$($runs[0].sha256)`` |",
    "| Browsers | $(($runs | ForEach-Object { "$($_.browser) $($_.version)" }) -join ', ') |", "| System | $($runs[0].system) |", "| Date | $($runs[0].date) |", '',
    '## How it was recorded', '',
    'Each browser started with a new, empty profile, so with empty caches. It had to send everything through a recorder on the same computer, which wrote down each place that was asked for and answered that there is no connection. The browser also reported what the page itself asked for. All made-up addresses end in `.invalid`, which can not exist.', '',
    'The last test lets an image in on purpose, after the question that a user gets. Both the browser and the recorder had to notice it, which shows that they would have noticed others.', ''
)
foreach ($run in $runs) {
    $text += "## $($run.browser) $($run.version)", '', '| Test | Checks | Result | Connections | Refused by the browser |', '| --- | --- | --- | --- | --- |'
    foreach ($test in $run.tests) {
        $result = $(if (@($test.failed | Where-Object { $_ }).Count) { "**failed:** $((@($test.failed) -join '; ') -replace '\|', '\|' -replace '\r?\n', ' ')" } else { 'passed' })
        $connections = $(if ($test.expected -eq 'let in') { "$(& $names $test.connections), let in on purpose" } else { & $names (@($test.connections) + @($test.requests) | Select-Object -Unique) })
        $text += "| $($test.test -replace '^Offline: ', '') | $($test.checks) | $result | $connections | $(& $names $test.refused) |"
    }
    $text += '', "What $($run.browser) asked for on its own account, for its updates and services: $(& $names $run.browsersOwn). The page has no part in that, but an isolated computer should have it blocked or switched off.", ''
}
$text += 'Firefox refuses some requests without reporting them, so it can list fewer than Edge in the last column. Before Edge refuses a frame, it already connects for it. Mermaid lets no frames into a diagram, which the tests check too.', '',
    'To repeat this: `app\check-offline.bat`, with Microsoft Edge and Firefox installed.', ''
[void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($out))
[System.IO.File]::WriteAllText($out, ($text -join "`n"), $utf8)
Write-Host "Evidence: $out"
if ($hasFailed) { Stop-Check 'see above' }
Write-Host 'The page needs no connection, in both browsers.' -ForegroundColor Green
exit 0
