# Publishes a new version. Run on the PC that has the game project:
#   .\release.ps1 -Version 1.0.0 -Godot "C:\path\to\Godot_v4.8-stable_win64.exe"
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
if (-not (Test-Path $preset)) { Copy-Item "$PSScriptRoot\installer\export_presets.cfg" $preset }

& $Godot --headless --path $Game --export-release "Windows Desktop" "$build\SIDEWAYS.exe" | Out-Host
if (-not (Test-Path "$build\SIDEWAYS.exe") -or -not (Test-Path "$build\SIDEWAYS.pck")) { throw "Godot export failed" }

$nsis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe"
& $nsis "/DVERSION=$Version" "/DSOURCE=$build" "/DOUTFILE=$setup" "$PSScriptRoot\installer\sideways.nsi" | Out-Host
if ($LASTEXITCODE -ne 0) { throw "Installer build failed" }

if ($BuildOnly) { Write-Host "Built $setup (not published)"; return }
# Only the installer is uploaded. The game project, with its keys file, never is.
gh release create "v$Version" $setup --repo AiwanSpartan/sideways-game --title "SIDEWAYS $Version" --generate-notes
