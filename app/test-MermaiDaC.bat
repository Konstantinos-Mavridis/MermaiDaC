<# : MermaiDaC tests - a batch launcher and a PowerShell script in one file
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
# Runs the regression tests in app\tests\MermaiDaC.tests.js on the built page: opened from
# disk, with no network, in Microsoft Edge without a window.
#
#   app\test-MermaiDaC.bat                  all tests
#   app\test-MermaiDaC.bat export           only tests with "export" in their name
#   app\test-MermaiDaC.bat page.html        another page; a filter can go before or after it
#
# Each test starts in a fresh page with nothing saved; a test with several steps reloads the
# page between them. This script only opens pages and collects results, over Edge's DevTools
# connection; what is tested is all in the JavaScript file.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$app = [System.IO.Path]::GetDirectoryName($env:MS_BAT)
$page = [System.IO.Path]::Combine($app, 'dist\MermaiDaC.html')
$filter = ''
foreach ($argument in @($env:MS_ARG1, $env:MS_ARG2)) {
    if ($argument -match '\.html?$') { $page = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine((Get-Location).ProviderPath, $argument)) }
    elseif ($argument) { $filter = $argument }
}
$stepTimeout = 240000   # milliseconds; the tests give up on their own much sooner

function Stop-Tests([string]$message) {
    Write-Host "Tests could not run: $message" -ForegroundColor Red
    exit 2
}

if (-not (Test-Path -LiteralPath $page -PathType Leaf)) { Stop-Tests "there is no $page; run app\build-MermaiDaC.bat first" }
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edge) { Stop-Tests 'Microsoft Edge was not found' }

# ---- The DevTools connection: one JSON message each way per command, with events in between.
$script:socket = $null
$script:lastId = 0
function Receive-Message([int]$timeout) {
    $buffer = New-Object byte[] 65536
    $stream = New-Object System.IO.MemoryStream
    do {
        $task = $script:socket.ReceiveAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$buffer)), [System.Threading.CancellationToken]::None)
        if (-not $task.Wait($timeout)) { throw 'Edge did not answer in time' }
        if ($task.Result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { throw 'Edge closed the connection' }
        $stream.Write($buffer, 0, $task.Result.Count)
    } until ($task.Result.EndOfMessage)
    return $utf8.GetString($stream.ToArray()) | ConvertFrom-Json
}
function Invoke-Edge([string]$method, [hashtable]$params = @{}, [int]$timeout = 30000) {
    $script:lastId++
    $id = $script:lastId
    $bytes = $utf8.GetBytes((@{ id = $id; method = $method; params = $params } | ConvertTo-Json -Compress -Depth 5))
    $sent = $script:socket.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$bytes)), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [System.Threading.CancellationToken]::None)
    if (-not $sent.Wait($timeout)) { throw 'Edge did not take a command in time' }
    while ($true) {
        $message = Receive-Message $timeout
        if ($message.method -eq 'Inspector.targetCrashed') { throw 'the page crashed' }
        if ($message.id -eq $id) {
            if ($message.error) { throw "${method}: $($message.error.message)" }
            return $message.result
        }
    }
}
# Returns what `expression` gives in the page that has just been opened or reloaded. It waits for
# `condition`, so a page that is still closing can't answer for the new one.
function Get-Answer([string]$condition, [string]$expression) {
    $guarded = "window.mermaidacTests && $condition ? $expression : 'not yet'"
    for ($try = 0; $try -lt 200; $try++) {
        $answer = $null
        try { $answer = Invoke-Edge 'Runtime.evaluate' @{ expression = $guarded; awaitPromise = $true; returnByValue = $true } $stepTimeout }
        catch { if ("$_" -notmatch 'context|navigated|Promise was collected') { throw } }
        if ($answer -and $answer.exceptionDetails) { throw "the test script failed: $($answer.exceptionDetails.exception.description)" }
        if ($answer -and $answer.result.value -cne 'not yet') { return $answer.result.value | ConvertFrom-Json }
        Start-Sleep -Milliseconds 50
    }
    $state = Invoke-Edge 'Runtime.evaluate' @{ expression = "location.search + location.hash + (window.mermaidacTests ? '' : ', where the test script did not run to its end')"; returnByValue = $true }
    throw "the page did not get to $condition; it is at $($state.result.value)"
}
function Open-Page([string]$file, [string]$address) {
    $opened = Invoke-Edge 'Page.navigate' @{ url = ([Uri]$file).AbsoluteUri + $address }
    if ($opened.errorText) { throw "the page could not be opened: $($opened.errorText)" }
}
$work = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "mermaidac-test-$PID")
[void][System.IO.Directory]::CreateDirectory($work)
$process = $null
$stopped = $null
$checks = 0
$failures = New-Object System.Collections.Generic.List[string]
$clock = [System.Diagnostics.Stopwatch]::StartNew()
try {
    $process = Start-Process -FilePath $edge -PassThru -WindowStyle Hidden -RedirectStandardOutput "$work\out.log" -RedirectStandardError "$work\err.log" -ArgumentList @(
        '--headless=new', '--disable-gpu', '--no-first-run', '--host-resolver-rules="MAP * ~NOTFOUND"', '--window-size=1280,800',
        '--remote-debugging-port=0', "--user-data-dir=`"$work\profile`"", 'about:blank'
    )
    $portFile = "$work\profile\DevToolsActivePort"
    $port = $null
    for ($try = 0; -not $port -and $try -lt 300; $try++) {
        if ($process.HasExited) { throw 'Edge ended as soon as it started' }
        try { $port = @([System.IO.File]::ReadAllLines($portFile))[0] } catch [System.IO.IOException] { Start-Sleep -Milliseconds 100 }
    }
    if (-not $port) { throw 'Edge did not open its DevTools connection' }
    $target = $null
    for ($try = 0; -not $target -and $try -lt 50; $try++) {
        $target = @(Invoke-RestMethod "http://127.0.0.1:$port/json/list" | ForEach-Object { $_ }) | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
        if (-not $target) { Start-Sleep -Milliseconds 100 }
    }
    if (-not $target) { throw 'Edge has no page to test in' }
    $script:socket = New-Object System.Net.WebSockets.ClientWebSocket
    if (-not $script:socket.ConnectAsync([Uri]$target.webSocketDebuggerUrl, [System.Threading.CancellationToken]::None).Wait(30000)) { throw 'the DevTools connection did not open' }

    [void](Invoke-Edge 'Page.enable')
    $tests = [System.IO.File]::ReadAllText([System.IO.Path]::Combine($app, 'tests\MermaiDaC.tests.js'), $utf8)
    [void](Invoke-Edge 'Page.addScriptToEvaluateOnNewDocument' @{ source = $tests })

    # An empty page, also from disk, shares the editor's storage: it is where each test's draft is
    # put in place. The test script can't do that as the editor's page opens. That is so early that
    # the browser can give it storage that is empty and isn't kept.
    $blank = "$work\blank.html"
    [System.IO.File]::WriteAllText($blank, '<!doctype html><title>Between tests</title>', $utf8)
    Open-Page $blank '?list'
    $all = @((Get-Answer "location.search === '?list'" 'mermaidacTests.list()') | ForEach-Object { $_ })
    $chosen = @($all | Where-Object { -not $filter -or $_.name.IndexOf($filter, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if (-not $chosen) { throw "no test has `"$filter`" in its name" }
    foreach ($test in $chosen) {
        $started = $clock.ElapsedMilliseconds
        $count = 0
        $failed = @()
        $notes = @()
        Open-Page $blank "?before=$($test.index)"
        [void](Get-Answer "location.search === '?before=$($test.index)' && document.readyState === 'complete'" "mermaidacTests.prepare($($test.index))")
        for ($step = 0; $step -lt $test.steps -and -not $failed; $step++) {
            if ($step) {
                [void](Invoke-Edge 'Runtime.evaluate' @{ expression = "location.hash = 'step-$step'" })
                [void](Invoke-Edge 'Page.reload')
            } else { Open-Page $page "?test=$($test.index)#step-0" }
            foreach ($result in @((Get-Answer "location.search === '?test=$($test.index)' && mermaidacTests.step === $step" 'mermaidacTests.run()') | ForEach-Object { $_ })) {
                $count++
                if ($result.error) { $failed += "$($result.name): $($result.error)" }
                if ($result.note) { $notes += "$($result.name): $($result.note)" }
            }
        }
        $checks += $count
        $time = ($clock.ElapsedMilliseconds - $started) / 1000
        $line = '{0} ({1} check{2}, {3:0.0} s)' -f $test.name, $count, $(if ($count -eq 1) { '' } else { 's' }), $time
        if ($failed) {
            Write-Host "  FAILED  $line" -ForegroundColor Red
            foreach ($text in $failed) { Write-Host "            $text" -ForegroundColor Red; $failures.Add("$($test.name) > $text")
                # GitHub shows this on the page of the run, to people who are not signed in as well.
                if ($env:GITHUB_ACTIONS) { Write-Host "::error title=$($test.name)::$($text -replace '%', '%25' -replace '\r?\n', '%0A')" }
            }
        } else { Write-Host "  ok      $line" }
        foreach ($text in $notes) { Write-Host "            $text" }   # what was measured
    }
} catch {
    $stopped = "$_"
} finally {
    if ($script:socket) {
        try { [void](Invoke-Edge 'Browser.close' @{} 5000) } catch { }
        $script:socket.Dispose()
    }
    if ($process -and -not $process.WaitForExit(10000)) { & cmd.exe /c "taskkill /PID $($process.Id) /T /F >nul 2>&1" }
    for ($try = 0; (Test-Path -LiteralPath $work) -and $try -lt 20; $try++) {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $work) { Start-Sleep -Milliseconds 250 }
    }
}
if ($stopped) { Stop-Tests $stopped }
$time = '{0:0} s' -f $clock.Elapsed.TotalSeconds
if ($failures.Count) {
    Write-Host "$($failures.Count) of $checks checks failed in $time." -ForegroundColor Red
    exit 1
}
Write-Host "All $checks checks passed in ${time}: $page" -ForegroundColor Green
exit 0
