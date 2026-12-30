<# : MermaiDaC check - a batch launcher and a PowerShell script in one file
@echo off
setlocal
rem cmd runs these lines; PowerShell reads them as a comment and runs the rest.
set "MS_BAT=%~f0"
set "MS_ARG1=%~1"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ([System.IO.File]::ReadAllText($env:MS_BAT))"
exit /b %ERRORLEVEL%
#>

# Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only
#
# Checks the built page the way people use it: opened from disk, with no network.
#   1. It must draw the starting diagram with the Mermaid version it names, and no warning.
#   2. It must draw a diagram that needs the plugins inside it - ELK, the hand-drawn look,
#      MathJax and both icon packs - with no warning from Mermaid.
#   3. It must point out a mistyped node name.
#
#   app\check-MermaiDaC.bat [page]   (default: app\dist\MermaiDaC.html)
#
# It needs Microsoft Edge, which runs without a window. The release workflow
# (.github\workflows\release.yml) runs this before it makes a release.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$app = [System.IO.Path]::GetDirectoryName($env:MS_BAT)
$page = [System.IO.Path]::Combine($app, 'dist\MermaiDaC.html')
if ($env:MS_ARG1) { $page = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine((Get-Location).ProviderPath, $env:MS_ARG1)) }

function Stop-Check([string]$message) {
    Write-Host "Check failed: $message" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path -LiteralPath $page -PathType Leaf)) { Stop-Check "there is no $page; run app\build-MermaiDaC.bat first" }
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edge) { Stop-Check 'Microsoft Edge was not found' }

$html = [System.IO.File]::ReadAllText($page, $utf8)
$version = @(([System.IO.File]::ReadAllText([System.IO.Path]::Combine($app, 'third-party\third-party.json'), $utf8) | ConvertFrom-Json).libraries)[0].version
$body = '<body>'
if (($html.Length - $html.Replace($body, '').Length) -ne $body.Length) { Stop-Check "the page doesn't have `"$body`" exactly once, so this check can't set up its diagram" }

# The editor starts with what it finds saved in the browser, and each run has a profile of its
# own, so a script ahead of the editor's can choose the diagram and its settings.
# Edge runs the page's clock ahead while the page is idle, and doesn't wait for a worker. So the
# page that needs the plugins gets none, and draws by itself. The tests cover drawing in a worker.
$plugins = @{
    code = "flowchart LR`n  A[`"fa:fa-car Car`"] --> B@{ icon: `"mdi:home`", form: `"square`", label: `"Home`" }`n  B --> C[`"`$`$E = mc^2`$`$`"]"
    layoutEngine = 'elk'
    look = 'handDrawn'
} | ConvertTo-Json -Compress
$typo = @{ code = "flowchart LR`n  Core --> WorkerA[Stream Processor]`n  WrokerA --> Queue[Event Bus]" } | ConvertTo-Json -Compress
$runs = @(
    @{ name = 'the starting diagram'; setup = ''; quiet = $true },
    @{ name = 'a diagram that needs the plugins'; setup = "<script>window.Worker = undefined; localStorage.setItem('mermaid_studio_state_v2', $(ConvertTo-Json $plugins -Compress));</script>"; quiet = $true },
    @{ name = 'a diagram with a mistyped name'; setup = "<script>localStorage.setItem('mermaid_studio_state_v2', $(ConvertTo-Json $typo -Compress));</script>"; says = 'WrokerA' }
)

$work = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "mermaidac-check-$PID")
[void][System.IO.Directory]::CreateDirectory($work)
$failure = $null
try {
    for ($i = 0; $i -lt $runs.Count -and -not $failure; $i++) {
        $run = $runs[$i]
        $copy = [System.IO.Path]::Combine($work, "run$i.html")
        $dom = [System.IO.Path]::Combine($work, "run$i.txt")
        [System.IO.File]::WriteAllText($copy, $html.Replace($body, $body + $run.setup), $utf8)
        $arguments = @(
            '--headless=new', '--disable-gpu', '--no-first-run', '--host-resolver-rules="MAP * ~NOTFOUND"',
            "--user-data-dir=`"$work\profile$i`"", '--virtual-time-budget=30000', '--dump-dom', "`"$(([Uri]$copy).AbsoluteUri)`""
        )
        $process = Start-Process -FilePath $edge -ArgumentList $arguments -RedirectStandardOutput $dom -RedirectStandardError "$dom.log" -PassThru -WindowStyle Hidden
        $null = $process.Handle   # without this, 5.1 forgets the process before it can be waited for
        if (-not $process.WaitForExit(120000)) { & cmd.exe /c "taskkill /PID $($process.Id) /T /F >nul 2>&1"; $failure = "$($run.name): Edge did not finish in two minutes"; break }
        # Edge's helper processes can hold the file for a moment after it ends.
        $result = $null
        for ($try = 0; $null -eq $result -and $try -lt 120; $try++) {
            try { $result = [System.IO.File]::ReadAllText($dom, $utf8) } catch [System.IO.IOException] { Start-Sleep -Milliseconds 250 }
        }
        if ($null -eq $result) { $failure = "$($run.name): Edge's output could not be read"; break }
        $shown = [regex]::Match($result, 'id="st-engine"[^>]*>([^<]*)<').Groups[1].Value
        if ($shown -cne "Mermaid $version") { $failure = "$($run.name): the page shows `"$shown`" as its Mermaid version, not Mermaid $version"; break }
        if ($result -notmatch 'id="output"><svg[^>]*aria-roledescription="flowchart') { $failure = "$($run.name): no diagram was drawn"; break }
        # The words of the list of problems, without its markup.
        $list = [regex]::Match($result, '(?s)<ul[^>]*id="problem-body"[^>]*>(.*?)<p[^>]*id="problem-rest"').Groups[1].Value
        $said = [System.Net.WebUtility]::HtmlDecode(([regex]::Replace($list, '<[^>]+>', ' ') -replace '\s+', ' ')).Trim()
        if ($run.quiet) {
            # A label icon or a formula that wasn't drawn stays in the diagram as the text it was written as;
            # an icon shape whose pack is missing makes Mermaid warn, which the problem panel shows.
            $svg = [regex]::Match($result, '(?s)id="output">(<svg.*?</svg>)').Groups[1].Value
            $left = @('fa:fa-car', '$$') | Where-Object { $svg.Contains($_) }
            if ($left) { $failure = "$($run.name): the diagram still shows $($left -join ' and ') as text"; break }
            $problem = [regex]::Match($result, '<div[^>]*id="problem"[^>]*>')
            if (-not $problem.Success) { $failure = "$($run.name): the page has no problem panel"; break }
            if ($problem.Value -notmatch '\shidden(=|\s|>)') {
                $failure = "$($run.name): the page warned: $said"; break
            }
        }
        if ($run.says -and -not $said.Contains($run.says)) { $failure = "$($run.name): the page doesn't point out $($run.says)"; break }
        Write-Host "  Mermaid $version draws $($run.name), from disk and offline."
    }
} finally {
    # Edge can keep a file open for a moment after it has ended.
    for ($try = 0; (Test-Path -LiteralPath $work) -and $try -lt 20; $try++) {
        if ($try) { Start-Sleep -Milliseconds 250 }
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}
if ($failure) { Stop-Check $failure }
Write-Host "The page works: $page" -ForegroundColor Green
exit 0
