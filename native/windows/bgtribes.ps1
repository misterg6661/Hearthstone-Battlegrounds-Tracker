# bgtribes.ps1 - Windows helper: kiolvassa a Hearthstone memoriajabol a lobby elerheto torzseit.
# A native/macos/bgtribes.m megfeleloje: kulon processz, hogy egy beragadt HearthMirror ne
# vigye magaval a fo alkalmazast. Forditani nem kell, a Windows beepitett PowerShellje futtatja.
#
# A HearthMirror.dll-t elsosorban a melle csomagolt hearthmirror mappabol veszi (az
# update-hearthmirror.ps1 tolti le a GitHubrol); ha az nincs, a telepitett Hearthstone Deck Trackerbol. Felulirhato:  bgtribes.ps1 -MirrorDll C:\...\HearthMirror.dll
#
# Hasznalat: bgtribes.ps1           -> a lobby torzsei (csak jatek kozben)
#            bgtribes.ps1 -Rating   -> a BG rating (MMR), menuben is
# Kimenet: egyetlen JSON sor a stdout-ra (ugyanaz a formatum, mint a macOS helpere).
#   siker:  {"ok":true,"tribes":["24","18",...],"battleTag":"..."}
#           {"ok":true,"rating":6543,"duosRating":4321}
#   hiba:   {"ok":false,"error":"..."}
param([string]$MirrorDll, [switch]$Rating)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# Egy sor JSON a stdout-ra, majd kilepes.
function Emit($obj, [int]$code) {
    [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
    exit $code
}

function Fail([string]$reason) {
    Emit @{ ok = $false; error = $reason } 1
}

# A HDT (Squirrel) verziozott mappakba telepul: a legujabb app-x.y.z kell.
function Find-MirrorDll {
    $root = Join-Path $env:LOCALAPPDATA 'HearthstoneDeckTracker'
    if (-not (Test-Path $root)) { return $null }
    $newest = Get-ChildItem $root -Directory -Filter 'app-*' |
        Where-Object { Test-Path (Join-Path $_.FullName 'HearthMirror.dll') } |
        Sort-Object { try { [version]($_.Name -replace '^app-', '') } catch { [version]'0.0' } } |
        Select-Object -Last 1
    if ($newest) { return Join-Path $newest.FullName 'HearthMirror.dll' }
    return $null
}

# a script melle csomagolt peldany (elsodleges)
function Find-BundledDll {
    $bundled = Join-Path $PSScriptRoot 'hearthmirror\HearthMirror.dll'
    if (Test-Path $bundled) { return $bundled }
    return $null
}

try {
    if (-not (Get-Process -Name Hearthstone -ErrorAction SilentlyContinue)) {
        Fail 'hearthstone_not_running'
    }

    if (-not $MirrorDll) { $MirrorDll = Find-BundledDll }
    if (-not $MirrorDll) { $MirrorDll = Find-MirrorDll }
    if (-not $MirrorDll -or -not (Test-Path $MirrorDll)) { Fail 'hearthmirror_missing' }

    # LoadFrom: a fuggosegeit (untapped-scry-dotnet stb.) a dll sajat mappajabol tolti be.
    $asm = [Reflection.Assembly]::LoadFrom($MirrorDll)
    $client = $asm.GetType('HearthMirror.Reflection', $true).GetProperty('Client').GetValue($null)
    if (-not $client) { Fail 'mirror_init_failed' }
    $api = $asm.GetType('HearthMirror.IReflection', $true)

    if ($Rating) {
        # a metodus neve HearthMirror-verzionkent GetBattlegroundRatingInfo / GetBattlegroundsRatingInfo
        $m = $api.GetMethods() | Where-Object { $_.Name -match '^GetBattlegrounds?RatingInfo$' } | Select-Object -First 1
        if (-not $m) { Fail 'rating_api_missing' }
        $info = $m.Invoke($client, $null)
        if (-not $info -or $null -eq $info.Rating) { Fail 'no_rating' }
        $out = @{ ok = $true; rating = [int]$info.Rating }
        if ($null -ne $info.DuosRating) { $out.duosRating = [int]$info.DuosRating }
        Emit $out 0
    }

    $avail = $api.GetMethod('GetAvailableBattlegroundsRaces').Invoke($client, $null)
    if (-not $avail -or $avail.Count -eq 0) {
        # Ez a NORMALIS allapot fomenuben: a GameState csak jatek kozben letezik.
        Fail 'no_gamestate'
    }

    # a LobbyInfo.tribes stringeket var
    $out = @{ ok = $true; tribes = @($avail | ForEach-Object { "$_" }) }
    try {
        $tag = $api.GetMethod('GetBattleTag').Invoke($client, $null)
        if ($tag -and $tag.Name) { $out.battleTag = "$($tag.Name)#$($tag.Number)" }
    } catch { }
    Emit $out 0
} catch {
    $e = $_.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    Fail "mirror_error: $($e.Message)"
}
