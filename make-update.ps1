# Publishes a small update: friends download only the files that changed since 1.3.0.
# Run on the PC that has the game project and an untouched installed 1.3.0:
#   .\make-update.ps1 -Version 1.3.1 -Godot "C:\path\to\Godot_v4.8-stable_win64.exe" -BuildOnly
#   .\make-update.ps1 -Version 1.3.1 -Godot "..." -UploadOnly
# Updates are always made against 1.3.0 (whose pieces stay on GitHub), so one update is enough from any version.
# Never delete the v1.3.0 release: new players download it first and then get the update.
param(
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Godot,
  [string]$Game = "$HOME\Documents\new-game-project",
  [string]$Base = "$env:LOCALAPPDATA\Programs\SIDEWAYS",   # a folder holding exactly the 1.3.0 files
  [switch]$BuildOnly,
  [switch]$UploadOnly
)
$ErrorActionPreference = "Stop"
$repo = "AiwanSpartan/sideways-game"
$build = Join-Path $env:TEMP "sideways-build"
$out = Join-Path $env:TEMP "sideways-update"      # also works as the installer's /base= for a test
$setup = Join-Path $env:TEMP "SIDEWAYS-Setup.exe"
$name = "update-$Version.bin"

if (-not $UploadOnly) {
  $manifest = "$PSScriptRoot\installer\manifest-1.3.0.json"
  foreach ($file in (Get-Content $manifest -Raw | ConvertFrom-Json).files) {
    $path = Join-Path $Base $file.path
    if (-not (Test-Path $path) -or (Get-FileHash $path -Algorithm SHA256).Hash -ne $file.sha256) { throw "$path is not the 1.3.0 file. Point -Base at an untouched 1.3.0." }
  }
  foreach ($dir in $build, $out) { if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }; New-Item -ItemType Directory $dir | Out-Null }
  Copy-Item "$PSScriptRoot\installer\export_presets.cfg" (Join-Path $Game "export_presets.cfg") -Force
  & $Godot --headless --path $Game --export-release "Windows Desktop" "$build\SIDEWAYS.exe" | Out-Host
  if (-not (Test-Path "$build\SIDEWAYS.exe") -or -not (Test-Path "$build\SIDEWAYS.pck")) { throw "Godot export failed" }

  $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  & $csc /nologo /optimize /r:System.Core.dll "/out:$out\MakePatch.exe" "$PSScriptRoot\installer\Patch.cs" "$PSScriptRoot\installer\MakePatch.cs" | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "MakePatch build failed" }
  # Earlier updates: a file one of them changed has to be in this one too.
  $old = "$out\earlier"
  New-Item -ItemType Directory $old | Out-Null
  $tags = gh release list --repo $repo --limit 100 --json tagName,isDraft | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw "Could not list the releases" }
  foreach ($tag in $tags | Where-Object { -not $_.isDraft -and $_.tagName -ne "v$Version" -and [version]$_.tagName.TrimStart("v") -gt [version]"1.3.0" }) {
    gh release download $tag.tagName --repo $repo --pattern "update-*.bin" --dir $old
    if ($LASTEXITCODE -ne 0) { throw "Could not get the update of $($tag.tagName)" }
  }
  $earlier = @(Get-ChildItem $old -Filter "update-*.bin" | ForEach-Object { $_.FullName })
  & "$out\MakePatch.exe" $Base $build "$out\$name" $earlier | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "Making the update failed" }
  $made = Get-Item "$out\$name"
  @{ version = $Version; name = $name; bytes = $made.Length; sha256 = (Get-FileHash $made -Algorithm SHA256).Hash } | ConvertTo-Json | Set-Content "$out\update.json" -Encoding ASCII
  Write-Host "Update download: $([Math]::Round($made.Length / 1MB, 1)) MB"

  $art = "$PSScriptRoot\installer\art"
  $packed = @("/resource:$manifest,manifest.json", "/resource:$out\update.json,update.json") + (Get-ChildItem $art | ForEach-Object { "/resource:$($_.FullName),$($_.Name)" })
  & $csc /nologo /target:winexe /optimize "/out:$setup" "/win32icon:$PSScriptRoot\installer\icon.ico" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Core.dll $packed "$PSScriptRoot\installer\Setup.cs" "$PSScriptRoot\installer\Patch.cs" | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "Installer build failed" }
  # What the game reads at start to see whether it is out of date (from the latest release).
  @{ version = $Version; name = $name; bytes = $made.Length; sha256 = (Get-FileHash $made -Algorithm SHA256).Hash; setup_bytes = (Get-Item $setup).Length; setup_sha256 = (Get-FileHash $setup -Algorithm SHA256).Hash } | ConvertTo-Json | Set-Content "$out\version.json" -Encoding ASCII
}
if ((Get-Content "$out\update.json" -Raw | ConvertFrom-Json).version -ne $Version -or -not (Test-Path $setup)) { throw "No build of $Version to upload" }
if ($BuildOnly) { Write-Host "Built $setup and $out\$name (not published)"; return }

$ErrorActionPreference = "Continue"
gh release view "v$Version" --repo $repo *> $null
$missing = $LASTEXITCODE -ne 0
$ErrorActionPreference = "Stop"
if ($missing) {
  gh release create "v$Version" --repo $repo --draft --title "SIDEWAYS $Version" --generate-notes
  if ($LASTEXITCODE -ne 0) { throw "Could not create the release" }
}
gh release upload "v$Version" "$out\$name" "$out\version.json" $setup --repo $repo --clobber
if ($LASTEXITCODE -ne 0) { throw "Upload failed. Run again with -UploadOnly." }
gh release edit "v$Version" --repo $repo --draft=false --latest
