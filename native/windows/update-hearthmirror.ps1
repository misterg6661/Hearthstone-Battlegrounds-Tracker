# update-hearthmirror.ps1 - a bgtribes.ps1 melle csomagolt HearthMirror frissitese.
# A HearthMirror.dll-t es a fuggosegeit a native/windows/hearthmirror mappaba teszi, igy a kesz
# app HDT nelkul is olvas. Elsodleges forras a HDT nyilvanos GitHub-kiadasa (HearthSim/HDT-Releases,
# *-full.nupkg = zip); csak akkor tolt le, ha ujabb kiadas van, mint a meglevo masolat
# (hearthmirror\VERSION). Ha a letoltes nem megy: a meglevo masolat marad, ennek hijan a telepitett
# HDT-bol masol.
#
# Hasznalat:  powershell -ExecutionPolicy Bypass -File native\windows\update-hearthmirror.ps1 [-From <HDT app-mappa>]
param([string]$From)

$ErrorActionPreference = 'Stop'

# HearthMirror + a nem .NET Framework-beli fuggosegei (a tobbi a GAC-bol jon)
$files = 'HearthMirror.dll', 'untapped-scry-dotnet.dll', 'Newtonsoft.Json.dll', 'System.Reflection.DispatchProxy.dll'
$dest = Join-Path $PSScriptRoot 'hearthmirror'
$versionFile = Join-Path $dest 'VERSION'

function Find-InstalledHdt {
    $root = Join-Path $env:LOCALAPPDATA 'HearthstoneDeckTracker'
    if (-not (Test-Path $root)) { return $null }
    $newest = Get-ChildItem $root -Directory -Filter 'app-*' |
        Where-Object { Test-Path (Join-Path $_.FullName 'HearthMirror.dll') } |
        Sort-Object { try { [version]($_.Name -replace '^app-', '') } catch { [version]'0.0' } } |
        Select-Object -Last 1
    if ($newest) { return $newest.FullName }
    return $null
}

function Install-Mirror([string]$src, [string]$label) {
    New-Item -ItemType Directory -Force $dest | Out-Null
    foreach ($f in $files) {
        Copy-Item (Join-Path $src $f) (Join-Path $dest $f) -Force
    }
    Set-Content $versionFile $label
    Write-Output "HearthMirror frissitve: $label -> $dest"
}

# letoltesi hiba: meglevo masolat > telepitett HDT; egyik nelkul nincs memoriaolvasas
function Give-Up([string]$reason) {
    if (Test-Path (Join-Path $dest 'HearthMirror.dll')) {
        Write-Warning "$reason - a meglevo HearthMirror marad ($(Get-Content $versionFile -ErrorAction SilentlyContinue))"
        exit 0
    }
    $hdt = Find-InstalledHdt
    if ($hdt) {
        Write-Warning "$reason - a telepitett HDT-bol masolom"
        Install-Mirror $hdt "local:$hdt"
        exit 0
    }
    Write-Error "$reason, es nincs se meglevo masolat, se telepitett HDT."
}

if ($From) {
    Install-Mirror $From "local:$From"
    exit 0
}

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
try {
    $release = Invoke-RestMethod 'https://api.github.com/repos/HearthSim/HDT-Releases/releases/latest' -UseBasicParsing
} catch { Give-Up 'a GitHub-kiadas nem kerdezheto le' }
$asset = $release.assets | Where-Object { $_.name -like '*-full.nupkg' } | Select-Object -First 1
if (-not $asset) { Give-Up "a $($release.tag_name) kiadasban nincs *-full.nupkg" }

$label = "HDT $($release.tag_name)"
if ((Test-Path (Join-Path $dest 'HearthMirror.dll')) -and (Get-Content $versionFile -ErrorAction SilentlyContinue) -eq $label) {
    Write-Output "HearthMirror naprakesz ($label)"
    exit 0
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) "bgtracker-hdt-$($release.tag_name)"
$zip = "$tmp.zip"   # az Expand-Archive .zip kiterjesztest var
try {
    Write-Output "letoltes: $($asset.name) ($([math]::Round($asset.size / 1MB)) MB)..."
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Expand-Archive $zip $tmp
} catch { Give-Up 'a letoltes nem sikerult' }
finally { Remove-Item $zip -Force -ErrorAction SilentlyContinue }

try {
    $dll = Get-ChildItem $tmp -Recurse -Filter 'HearthMirror.dll' | Select-Object -First 1
    if (-not $dll) { Give-Up 'a csomagban nincs HearthMirror.dll' }
    Install-Mirror $dll.DirectoryName $label
} finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
