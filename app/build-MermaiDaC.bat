<# : MermaiDaC build - a batch launcher and a PowerShell script in one file
@echo off
setlocal
rem cmd reads the first line as a label and runs these lines; PowerShell reads
rem everything up to the end of this part as a comment and runs the rest.
rem (So this part must not contain the comment-closing marker anywhere else.)
set "MS_BAT=%~f0"
set "MS_ARG1=%~1"
set "MS_ARG2=%~2"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ([System.IO.File]::ReadAllText($env:MS_BAT))"
exit /b %ERRORLEVEL%
#>

# Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only
#
# Makes app\dist\MermaiDaC.html: the editor with Mermaid 13 and all its plugins and
# icon packs inside it, in one file that needs no server, no network and no other files.
#
#   app\build-MermaiDaC.bat [output file]   download what is missing, then build
#   app\build-MermaiDaC.bat -FetchOnly      only download (and check) the third-party files
#
# 1. Downloads the files listed in app\third-party\third-party.json into app\third-party\.
#    Each must have exactly the SHA-256 listed there; anything else is refused and not
#    kept. Files that are already there and match are kept, so later runs need no network.
#    The Mermaid package (an npm .tgz) is unpacked next to it, for MermaiDaC.bat to serve
#    and for step 2. Other files in app\third-party\ are left alone.
# 2. Puts MermaiDaC.css, types.js, patterns.js, questions.js, checks.js and MermaiDaC.js into MermaiDaC.html, all from app\src\, in
#    place of the tags that load them. Mermaid's ES modules go in as one block, gzipped and in
#    Base64; the editor gives each module an address in memory and loads them through an
#    import map. For that, the build changes the addresses the modules load each other
#    from, and nothing else in them. Each icon pack goes in as a block of its own.
#    The license texts go into the page as well: LICENSE, and those of the libraries.
#
# The same sources give the same page: it holds no dates or random values.
# To change a version, edit app\third-party\third-party.json and the matching paths in
# ENGINE_SRC and ICON_PACKS in app\src\MermaiDaC.js; the build stops if they disagree.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$sha256 = [System.Security.Cryptography.SHA256]::Create()

# The address the build gives Mermaid's modules. Nothing is ever loaded from it: the page's
# import map points each module's address at its copy in memory. (".invalid" can't resolve.)
$moduleBase = 'https://mermaidac.invalid/mermaid/'

# When started with a double-click, keep the window open so the result can be read.
function Exit-Build([int]$code) {
    try {
        $cmd = Get-CimInstance Win32_Process -Filter "ProcessId=$((Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId)"
        $starter = Get-CimInstance Win32_Process -Filter "ProcessId=$($cmd.ParentProcessId)"
        if ($starter.Name -eq 'explorer.exe') { & cmd.exe /c pause }
    } catch { }
    exit $code
}

function Stop-Build([string]$message) {
    Write-Host "Build failed: $message" -ForegroundColor Red
    Exit-Build 1
}

function Get-Sha256Hex([byte[]]$bytes) {
    return (($sha256.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') }) -join '')
}

function Read-Text([string]$path) {
    return ([System.IO.File]::ReadAllText($path, $utf8) -replace "`r`n?", "`n")
}

function Get-Gzip([byte[]]$bytes) {
    $buffer = New-Object System.IO.MemoryStream
    $gzip = New-Object System.IO.Compression.GZipStream($buffer, [System.IO.Compression.CompressionLevel]::Optimal)
    $gzip.Write($bytes, 0, $bytes.Length)
    $gzip.Dispose()
    return $buffer.ToArray()
}

# Replaces text by position, never through a regex, so "$" in it stays as it is.
function Set-Once([string]$text, [string]$find, [string]$replacement, [string]$what) {
    $at = $text.IndexOf($find, [System.StringComparison]::Ordinal)
    if ($at -lt 0) { Stop-Build "app\src\MermaiDaC.html has no $what ($find)" }
    if ($text.IndexOf($find, $at + 1, [System.StringComparison]::Ordinal) -ge 0) { Stop-Build "app\src\MermaiDaC.html has more than one $what ($find)" }
    return $text.Substring(0, $at) + $replacement + $text.Substring($at + $find.Length)
}

# Unpacks an npm package (a gzipped tar of package/...) into a folder: plain files only, and
# only inside the folder. Windows PowerShell 5.1 has no tar of its own.
function Expand-NpmPackage([byte[]]$tgz, [string]$target) {
    $source = New-Object System.IO.Compression.GZipStream((New-Object System.IO.MemoryStream(, $tgz)), [System.IO.Compression.CompressionMode]::Decompress)
    $tarStream = New-Object System.IO.MemoryStream
    $source.CopyTo($tarStream)
    $tar = $tarStream.ToArray()
    $ascii = [System.Text.Encoding]::ASCII
    $pos = 0
    $count = 0
    $longName = $null
    while ($pos + 512 -le $tar.Length) {
        $name = $ascii.GetString($tar, $pos, 100).Split([char]0)[0]
        if (-not $name) { break }
        $size = [Convert]::ToInt64(($ascii.GetString($tar, $pos + 124, 12).Trim([char]0, ' ')), 8)
        $type = [char]$tar[$pos + 156]
        $prefix = $ascii.GetString($tar, $pos + 345, 155).Split([char]0)[0]
        if ($prefix) { $name = "$prefix/$name" }
        $data = $pos + 512
        if ($type -eq 'x') {
            # A pax header: it may carry the next entry's full path.
            foreach ($record in ($utf8.GetString($tar, $data, $size) -split "`n")) {
                if ($record -match '^\d+ path=(.*)$') { $longName = $Matches[1] }
            }
        } elseif ($type -eq '0' -or $type -eq [char]0) {
            if ($longName) { $name = $longName; $longName = $null }
            if (-not $name.StartsWith('package/') -or $name -match '(^|/)\.\.?(/|$)' -or $name -cnotmatch '^[A-Za-z0-9._/@+-]+$') { Stop-Build "the Mermaid package holds an unexpected file name: $name" }
            $path = [System.IO.Path]::Combine($target, $name.Substring(8).Replace('/', '\'))
            [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($path))
            $bytes = New-Object byte[] $size
            [Array]::Copy($tar, $data, $bytes, 0, $size)
            [System.IO.File]::WriteAllBytes($path, $bytes)
            $count++
        } elseif ($type -ne '5' -and $type -ne 'g') {
            Stop-Build "the Mermaid package holds an entry of an unexpected type ($type): $name"
        }
        $pos = $data + [Math]::Ceiling($size / 512) * 512
    }
    return $count
}

$app = [System.IO.Path]::GetDirectoryName($env:MS_BAT)
$root = [System.IO.Path]::GetDirectoryName($app)
$thirdParty = [System.IO.Path]::Combine($app, 'third-party')
$out = [System.IO.Path]::Combine($app, 'dist\MermaiDaC.html')
$fetchOnly = $false
foreach ($arg in @($env:MS_ARG1, $env:MS_ARG2)) {
    if (-not $arg) { continue }
    if ($arg -ieq '-FetchOnly') { $fetchOnly = $true }
    elseif ($arg.StartsWith('-')) { Stop-Build "unknown option $arg (there is only -FetchOnly, or an output file)" }
    else { $out = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine((Get-Location).ProviderPath, $arg)) }
}

# ---- 1. Download ---------------------------------------------------------------

try {
    $manifest = Read-Text ([System.IO.Path]::Combine($thirdParty, 'third-party.json')) | ConvertFrom-Json
} catch {
    Stop-Build "app\third-party\third-party.json can't be read ($($_.Exception.Message))"
}

function Test-RelativePath([string]$name) {
    return ($name -cmatch '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$' -and $name -notmatch '(^|/)\.\.?(/|$)')
}

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$downloaded = 0
$kept = 0
foreach ($library in $manifest.libraries) {
    foreach ($entry in $library.files) {
        $name = "$($entry.file)"
        $expected = "$($entry.sha256)"
        if (-not (Test-RelativePath $name)) { Stop-Build "unexpected file name $name in third-party.json" }
        if ($expected -cnotmatch '^[0-9a-f]{64}$') { Stop-Build "$name has no SHA-256 in third-party.json" }
        if (-not "$($entry.url)".StartsWith('https://')) { Stop-Build "$name has no https:// address in third-party.json" }

        $target = [System.IO.Path]::Combine($thirdParty, $name.Replace('/', '\'))
        $bytes = $null
        if (Test-Path -LiteralPath $target -PathType Leaf) {
            $bytes = [System.IO.File]::ReadAllBytes($target)
            if ((Get-Sha256Hex $bytes) -eq $expected) { $kept++ }
            else { Write-Host "  app/third-party/$name is not the pinned file; downloading it again." -ForegroundColor Yellow; $bytes = $null }
        }
        if ($null -eq $bytes) {
            try {
                $bytes = (Invoke-WebRequest -Uri "$($entry.url)" -UseBasicParsing -TimeoutSec 120).RawContentStream.ToArray()
            } catch {
                Stop-Build "could not download $($entry.url) ($($_.Exception.Message)). The first build needs an internet connection."
            }
            $got = Get-Sha256Hex $bytes
            if ($got -ne $expected) { Stop-Build "$($entry.url) has SHA-256 $got, not the pinned $expected, so it was refused." }
            [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($target))
            [System.IO.File]::WriteAllBytes("$target.tmp", $bytes)
            Move-Item -LiteralPath "$target.tmp" -Destination $target -Force
            Write-Host "  Downloaded app/third-party/$name"
            $downloaded++
        }

        # An npm package is unpacked once; a note of the package's SHA-256 says which one is there.
        if ($entry.unpack) {
            if (-not (Test-RelativePath "$($entry.unpack)")) { Stop-Build "unexpected folder $($entry.unpack) in third-party.json" }
            $folder = [System.IO.Path]::Combine($thirdParty, "$($entry.unpack)".Replace('/', '\'))
            $note = [System.IO.Path]::Combine($folder, '.unpacked')
            if (-not (Test-Path -LiteralPath $note -PathType Leaf) -or ([System.IO.File]::ReadAllText($note).Trim() -ne $expected)) {
                if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force }
                $files = Expand-NpmPackage $bytes $folder
                [System.IO.File]::WriteAllText($note, $expected)
                Write-Host "  Unpacked $files files to app/third-party/$($entry.unpack)"
            }
        }
    }
}
Write-Host "Third-party files: $downloaded downloaded, $kept already there, all checked."
if ($fetchOnly) { Exit-Build 0 }

# ---- 2. Merge ------------------------------------------------------------------

function Read-Source([string]$name) {
    $path = [System.IO.Path]::Combine($app, "src\$name")
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { Stop-Build "app\src\$name is missing" }
    return (Read-Text $path)
}

# Text that would end an inline <style> or <script> early, or put the HTML parser
# into its escaped script state, must not be embedded.
function Assert-Inlinable([string]$text, [string]$name, [string]$tag) {
    foreach ($bad in "</$tag", '<!--') {
        if ($text.IndexOf($bad, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { Stop-Build "$name contains '$bad', which can't be embedded." }
    }
}

function Get-Block([byte[]]$bytes) { return [Convert]::ToBase64String((Get-Gzip $bytes)) }

$page = Read-Source 'MermaiDaC.html'
$css = Read-Source 'MermaiDaC.css'
$js = Read-Source 'MermaiDaC.js'
$types = Read-Source 'types.js'
$patterns = Read-Source 'patterns.js'
$questions = Read-Source 'questions.js'
$checks = Read-Source 'checks.js'
$cli = Read-Source 'check-cli.mjs'
Assert-Inlinable $css 'app\src\MermaiDaC.css' 'style'
Assert-Inlinable $js 'app\src\MermaiDaC.js' 'script'
Assert-Inlinable $types 'app\src\types.js' 'script'
Assert-Inlinable $patterns 'app\src\patterns.js' 'script'
Assert-Inlinable $questions 'app\src\questions.js' 'script'
Assert-Inlinable $checks 'app\src\checks.js' 'script'

$engines = @($manifest.libraries | ForEach-Object { $_.files } | Where-Object { $_.use -eq 'engine' })
if ($engines.Count -ne 1) { Stop-Build "third-party.json must list exactly one engine, not $($engines.Count)" }
$engine = $engines[0]
$engineSrc = "../third-party/$($engine.unpack)/$($engine.entry)"
$named = @([regex]::Matches($js, "const ENGINE_SRC = '([^']+)';") | ForEach-Object { $_.Groups[1].Value })
if ($named.Count -ne 1 -or $named[0] -cne $engineSrc) { Stop-Build "ENGINE_SRC in app\src\MermaiDaC.js must be '$engineSrc', as in third-party.json" }

$icons = @($manifest.libraries | ForEach-Object { $_.files } | Where-Object { $_.use -eq 'icons' } | ForEach-Object { "../third-party/$($_.file)" })
$usedIcons = @([regex]::Matches($js, "\{ src: '(\.\./third-party/iconify/[^']+)', names:") | ForEach-Object { $_.Groups[1].Value })
$difference = @(Compare-Object $usedIcons $icons)
if ($difference.Count) { Stop-Build "ICON_PACKS in app\src\MermaiDaC.js and third-party.json name different icon packs: $(($difference | ForEach-Object { $_.InputObject }) -join ', ')" }

# Mermaid's modules. The entry loads its chunks as "./chunks/<name>.mjs", the chunks load each
# other as "./<name>.mjs", and the lazy parts are found from the entry's own address
# (import.meta.url). All of these become addresses under $moduleBase.
$packageDir = [System.IO.Path]::Combine($thirdParty, "$($engine.unpack)".Replace('/', '\'))
$modules = [ordered]@{}
$modules["$($engine.entry)"] = [System.IO.File]::ReadAllText([System.IO.Path]::Combine($packageDir, "$($engine.entry)".Replace('/', '\')), $utf8)
$chunkDir = [System.IO.Path]::Combine($packageDir, "$($engine.modules)".Replace('/', '\'))
foreach ($file in (Get-ChildItem -LiteralPath $chunkDir -Filter '*.mjs' | Sort-Object Name)) {
    $modules["$($engine.modules)/$($file.Name)"] = [System.IO.File]::ReadAllText($file.FullName, $utf8)
}
# Our changes to its modules: each piece of code has to be there exactly once, or it isn't the code
# that the change was made for.
$patchDir = [System.IO.Path]::Combine($app, 'patches')
foreach ($file in (Get-ChildItem -LiteralPath $patchDir -Filter '*.json' | Sort-Object Name)) {
    $patch = [System.IO.File]::ReadAllText($file.FullName, $utf8) | ConvertFrom-Json
    if (-not $modules.Contains("$($patch.module)")) { Stop-Build "app\patches\$($file.Name) is for $($patch.module), which is not in the package" }
    $source = $modules["$($patch.module)"]
    foreach ($change in $patch.changes) {
        $at = $source.IndexOf($change.from, [StringComparison]::Ordinal)
        if ($at -lt 0 -or $source.IndexOf($change.from, $at + 1, [StringComparison]::Ordinal) -ge 0) { Stop-Build "app\patches\$($file.Name) doesn't fit this version of $($patch.module): $($change.why)" }
        $source = $source.Substring(0, $at) + $change.to + $source.Substring($at + $change.from.Length)
    }
    if ($patch.add) { $source = $source.TrimEnd("`n") + "`n" + (Read-Text ([System.IO.Path]::Combine($patchDir, "$($patch.add)"))).TrimEnd("`n") + "`n" }
    $modules["$($patch.module)"] = $source
    Write-Host ("  Changed {0}: {1} places, see app\patches\{2}" -f $patch.module, @($patch.changes).Count, $file.Name)
}
$entryDir = "$($engine.entry)".Substring(0, "$($engine.entry)".LastIndexOf('/') + 1)
$importPattern = [regex]'(\bfrom\s*|\bimport\s*\(?\s*)"(\./[A-Za-z0-9._/-]+\.mjs)"'
$index = @()
$sources = New-Object System.Text.StringBuilder
$rawBytes = 0
foreach ($path in @($modules.Keys)) {
    $source = $modules[$path]
    $rawBytes += $utf8.GetByteCount($source)
    $dir = $path.Substring(0, $path.LastIndexOf('/') + 1)
    $source = $importPattern.Replace($source, {
        param($m)
        $resolved = ([Uri]::new([Uri]::new($moduleBase + $dir), $m.Groups[2].Value)).AbsoluteUri
        if (-not $resolved.StartsWith($moduleBase)) { Stop-Build "$path loads $($m.Groups[2].Value), outside the package" }
        $relative = $resolved.Substring($moduleBase.Length)
        if (-not $modules.Contains($relative)) { Stop-Build "$path loads $relative, which is not in the package" }
        return $m.Groups[1].Value + '"' + $resolved + '"'
    })
    $selfUrl = ([regex]::Matches($source, 'import\.meta\.url')).Count
    if ($path -eq "$($engine.entry)") {
        if ($selfUrl -ne 1) { Stop-Build "Mermaid's entry module uses import.meta.url $selfUrl times; this build expects once. See how it finds its chunks." }
        $source = $source.Replace('import.meta.url', '"' + $moduleBase + $path + '"')
    } elseif ($selfUrl) {
        Stop-Build "$path uses import.meta.url; this build can only give the entry module its address"
    }
    if ([regex]::IsMatch($source, '(\bfrom\s*|\bimport\s*\(?\s*)"\.\.?/')) { Stop-Build "$path still loads a module by a relative address" }
    $index += '["' + $path + '",' + $source.Length + ']'
    [void]$sources.Append($source)
}
# One line of [path, length] pairs, then every module's text, one after another.
$bundle = '[' + ($index -join ',') + "]`n" + $sources.ToString()
$packed = Get-Block ($utf8.GetBytes($bundle))
$blocks = @("  <script type=`"text/plain`" id=`"mermaid-modules`" data-base=`"$moduleBase`" data-entry=`"$($engine.entry)`">$packed</script>")
Write-Host ("  Embedded Mermaid {0}: {1} modules, {2:N1} MB -> {3:N1} MB" -f $manifest.libraries[0].version, $modules.Count, ($rawBytes / 1MB), ($packed.Length / 1MB))

foreach ($src in $icons) {
    $bytes = [System.IO.File]::ReadAllBytes([System.IO.Path]::Combine($thirdParty, $src.Substring('../third-party/'.Length).Replace('/', '\')))
    $packed = Get-Block $bytes
    $blocks += "  <script type=`"text/plain`" data-icons=`"$src`">$packed</script>"
    Write-Host ("  Embedded {0}: {1:N1} MB -> {2:N1} MB" -f $src.Substring('../third-party/'.Length), ($bytes.Length / 1MB), ($packed.Length / 1MB))
}

$notices = @("This page contains these libraries. Mermaid's modules are unchanged except for the addresses they load each other from, and for the layout engine ELK in them: MermaiDaC changed it on 2026-12-20 to work faster, with the same results. The changes are in app/patches of MermaiDaC's source code, and under ELK's own licences.")
foreach ($library in $manifest.libraries) {
    foreach ($entry in $library.files) {
        foreach ($file in @($entry.notices)) {
            if (-not $file) { continue }
            $text = Read-Text ([System.IO.Path]::Combine($thirdParty, "$($entry.unpack)/$file".Replace('/', '\')))
            $notices += "==== $($library.name) $($library.version) ($($library.license)): $file ====`n`n$($text.Trim())"
        }
    }
    if ($library.bundled_notices) {
        $path = [System.IO.Path]::Combine($thirdParty, "$($library.bundled_notices)")
        if (-not "$($library.bundled_notices)".Contains("$($library.version)")) { Stop-Build "$($library.bundled_notices) is not for $($library.name) $($library.version); see third-party.json" }
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { Stop-Build "app\third-party\$($library.bundled_notices) is missing" }
        $notices += "==== $($library.name) $($library.version): more licence texts ====`n`n$((Read-Text $path).Trim())"
    }
    if ($library.attribution) {
        $notices += "==== $($library.name) $($library.version) ($($library.license)) ====`n`n$($library.attribution)"
    }
}
$notice = $notices -join "`n`n"
Assert-Inlinable $notice 'a license text' 'script'
$blocks += "  <script type=`"text/plain`" id=`"third-party-notices`">`n$notice`n</script>"

$licensePath = [System.IO.Path]::Combine($root, 'LICENSE')
if (-not (Test-Path -LiteralPath $licensePath -PathType Leaf)) { Stop-Build 'LICENSE is missing' }
$license = (Read-Text $licensePath).Trim("`n")
Assert-Inlinable $license 'LICENSE' 'script'
$blocks += "  <script type=`"text/plain`" id=`"license`">`n$license`n</script>"

$page = [regex]::Replace($page, '(?m)^  <!-- Mermaid and the icon packs load from app/third-party: .*-->\n', '')
$page = Set-Once $page '  <!-- build:engine -->' ($blocks -join "`n") 'place for the engine'
# With everything inside, the page's own policy needs no files at all.
$page = Set-Once $page "      var own = "" 'self'"";   // build:own (the built page has everything inside, so it needs no files)" "      var own = '';" 'policy'
$page = Set-Once $page '<link rel="stylesheet" href="MermaiDaC.css">' "<style>`n$($css.TrimEnd("`n"))`n  </style>" 'stylesheet link'

# Nothing in the page's own markup may still load a file (a new stylesheet, script or
# image needs a step here). Checked before the script goes in: code may hold such text.
$markup = [regex]::Replace($page, '(?s)<(script|style)\b[^>]*>.*?</\1>', { param($m) if (@('<script src="types.js"></script>', '<script src="patterns.js"></script>', '<script src="questions.js"></script>', '<script src="checks.js"></script>', '<script src="MermaiDaC.js"></script>') -ccontains $m.Value) { '' } elseif ($m.Value -match '^<script[^>]*\ssrc=') { $m.Value } else { '' } })
# (Links are fine: they load nothing.)
$markup = [regex]::Replace($markup, '<a\s[^>]*>', '')
$left = [regex]::Match($markup, '(?i)\s(src|href)="(?!data:|#)[^"]*"')
if ($left.Success) { Stop-Build "app\src\MermaiDaC.html still loads a file after the merge: $($left.Value.Trim())" }

$page = Set-Once $page '<script src="types.js"></script>' "<script>`n$($types.TrimEnd("`n"))`n  </script>" 'script tag'
$page = Set-Once $page '<script src="patterns.js"></script>' "<script>`n$($patterns.TrimEnd("`n"))`n  </script>" 'script tag'
$page = Set-Once $page '<script src="questions.js"></script>' "<script>`n$($questions.TrimEnd("`n"))`n  </script>" 'script tag'
$page = Set-Once $page '<script src="checks.js"></script>' "<script>`n$($checks.TrimEnd("`n"))`n  </script>" 'script tag'
$page = Set-Once $page '<script src="MermaiDaC.js"></script>' "<script>`n$($js.TrimEnd("`n"))`n  </script>" 'script tag'
# How far the page has come in, its loading screen tells from its length. That is rounded, so that a new version number doesn't change it.
$page = Set-Once $page '      var size = 0;   // build:size (about how long the built page is; unbuilt, its files come one by one)' "      var size = $([long]([Math]::Round($page.Length / 100000) * 100000));" 'size of the page'
$page = Set-Once $page '<html' "<!-- Built by app/build-MermaiDaC.bat from app/src/. Don't edit this file: change the files in app/src/ and build again. -->`n<html" 'html tag'

$pageBytes = $utf8.GetBytes($page)
[void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($out))
# Windows keeps a file's existing capitalisation when it is overwritten in place, so the
# page is written beside the target and moved over it: the name always ends up as given.
[System.IO.File]::WriteAllBytes("$out.tmp", $pageBytes)
Move-Item -LiteralPath "$out.tmp" -Destination $out -Force
Write-Host ("Wrote {0} ({1:N1} MB)" -f $out, ($pageBytes.Length / 1MB)) -ForegroundColor Green
Write-Host "  SHA-256 $(Get-Sha256Hex $pageBytes)"

# The command line, beside the page: the same checks and the same Mermaid, in one file for Node.js.
$version = [regex]::Match($js, "const VERSION = '([^']+)'").Groups[1].Value
$engineBlock = [regex]::Match($blocks[0], '>([^<]+)</script>$').Groups[1].Value
$notIn = @($manifest.libraries | Where-Object { -not @($_.files | Where-Object { $_.use -eq 'engine' }).Count } | ForEach-Object { "==== $($_.name) " })   # the icons
$cliNotice = @($notices | Where-Object { $text = $_; -not @($notIn | Where-Object { $text.StartsWith($_) }).Count }) -join "`n`n"
$licences = Get-Block ($utf8.GetBytes("$license`n`n`n$($cliNotice.Replace('This page contains', 'This file contains'))`n"))
$cli = Set-Once $cli 'const parts = await fromSource();   // build:parts' "$($checks.TrimEnd("`n"))`nconst parts = fromPackage({ checks: ArchitectureChecks, version: '$version', base: '$moduleBase', entry: '$($engine.entry)',`n  packed: '$engineBlock',`n  licences: '$licences' });" 'place for its parts'
$cli = Set-Once $cli "#!/usr/bin/env node`n" "#!/usr/bin/env node`n// Built by app/build-MermaiDaC.bat from app/src/. Don't edit this file: change the files in app/src/ and build again.`n" 'first line'
$cliBytes = $utf8.GetBytes($cli)
$cliOut = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($out), 'mermaidac-check.mjs')
[System.IO.File]::WriteAllBytes("$cliOut.tmp", $cliBytes)
Move-Item -LiteralPath "$cliOut.tmp" -Destination $cliOut -Force
Write-Host ("Wrote {0} ({1:N1} MB)" -f $cliOut, ($cliBytes.Length / 1MB)) -ForegroundColor Green
Write-Host "  SHA-256 $(Get-Sha256Hex $cliBytes)"
Exit-Build 0
