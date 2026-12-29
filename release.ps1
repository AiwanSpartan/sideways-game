# Publishes a new version. Run on the PC that has the game project:
#   .\release.ps1 -Version 1.0.0 -Godot "C:\path\to\Godot_v4.8-stable_win64.exe"
# The upload is big (several GB), so leave the PC on and awake.
# Needs: Godot 4.8 with its export templates, NSIS, and the GitHub CLI (gh, signed in).
param(
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Godot,
  [string]$Game = "$HOME\Documents\new-game-project",
  [switch]$BuildOnly
)
$ErrorActionPreference = "Stop"
$build = Join-Path $env:TEMP "sideways-build"
$setup = Join-Path $env:TEMP "SIDEWAYS-Setup.exe"
if (Test-Path $build) { Remove-Item $build -Recurse -Force }
if (Test-Path $setup) { Remove-Item $setup -Force }
New-Item -ItemType Directory $build | Out-Null

$preset = Join-Path $Game "export_presets.cfg"
Copy-Item "$PSScriptRoot\installer\export_presets.cfg" $preset -Force

& $Godot --headless --path $Game --export-release "Windows Desktop" "$build\SIDEWAYS.exe" | Out-Host
if (-not (Test-Path "$build\SIDEWAYS.exe") -or -not (Test-Path "$build\SIDEWAYS.pck")) { throw "Godot export failed" }

# GitHub files must be under 2 GiB, so the game goes up in pieces and a small installer fetches them.
$parts = Join-Path $env:TEMP "sideways-parts"
if (Test-Path $parts) { Remove-Item $parts -Recurse -Force }
& "$PSScriptRoot\installer\pack.ps1" -Source $build -Out $parts -Version $Version
$sizeKb = [long]((Get-ChildItem $build -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
$repo = "AiwanSpartan/sideways-game"

$nsis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe"
& $nsis "/DVERSION=$Version" "/DMANIFEST=$parts\manifest.json" "/DBASE=https://github.com/$repo/releases/download/v$Version" "/DSIZE_KB=$sizeKb" "/DOUTFILE=$setup" "$PSScriptRoot\installer\sideways.nsi" | Out-Host
if ($LASTEXITCODE -ne 0) { throw "Installer build failed" }

if ($BuildOnly) { Write-Host "Built $setup and the pieces in $parts (not published)"; return }
# Only the installer and the game's pieces are uploaded. The game project, with its keys file, never is.
# Everything goes into a hidden draft first, so friends never see half a release.
$ErrorActionPreference = "Continue"   # Windows PowerShell would stop on gh's "not found" message
gh release view "v$Version" --repo $repo *> $null
$missing = $LASTEXITCODE -ne 0
$ErrorActionPreference = "Stop"
if ($missing) {
  gh release create "v$Version" --repo $repo --draft --title "SIDEWAYS $Version" --generate-notes
  if ($LASTEXITCODE -ne 0) { throw "Could not create the release" }
}
foreach ($file in @((Get-ChildItem $parts -Filter *.gz | Sort-Object Name).FullName) + $setup) {
  for ($try = 1; ; $try++) {
    gh release upload "v$Version" $file --repo $repo --clobber
    if ($LASTEXITCODE -eq 0) { break }
    if ($try -ge 5) { throw "Upload of $file failed. Run release.ps1 again." }
    Start-Sleep -Seconds 20
  }
}
gh release edit "v$Version" --repo $repo --draft=false --latest
