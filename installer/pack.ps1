# Cuts an exported game into compressed pieces small enough for GitHub (under 2 GiB each)
# and writes manifest.json, the list the installer downloads from.
param(
  [Parameter(Mandatory)][string]$Source,   # the Godot export folder
  [Parameter(Mandatory)][string]$Out,      # where the pieces go
  [Parameter(Mandatory)][string]$Version,
  [long]$ChunkBytes = 512MB
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory $Out -Force | Out-Null
$root = (Resolve-Path $Source).Path
$buffer = New-Object byte[] (4MB)
$files = @()
$n = 0
foreach ($file in Get-ChildItem $root -Recurse -File | Sort-Object FullName) {
  $parts = @()
  $in = [IO.File]::OpenRead($file.FullName)
  try {
    do {
      $n++
      $name = "part{0:D3}.gz" -f $n
      $path = Join-Path (Resolve-Path $Out).Path $name
      $to = [IO.File]::Create($path)
      $gz = New-Object IO.Compression.GZipStream($to, [IO.Compression.CompressionLevel]::Optimal)
      $taken = [long]0
      while ($taken -lt $ChunkBytes) {
        $read = $in.Read($buffer, 0, [int][Math]::Min($buffer.Length, $ChunkBytes - $taken))
        if ($read -eq 0) { break }
        $gz.Write($buffer, 0, $read)
        $taken += $read
      }
      $gz.Dispose(); $to.Dispose()
      $parts += [ordered]@{ name = $name; bytes = (Get-Item $path).Length; raw = $taken; sha256 = (Get-FileHash $path -Algorithm SHA256).Hash }
      Write-Host "$name  $($file.Name)"
    } while ($in.Position -lt $in.Length)
  } finally { $in.Dispose() }
  $files += [ordered]@{
    path = $file.FullName.Substring($root.Length).TrimStart('\', '/')
    bytes = $file.Length
    sha256 = (Get-FileHash $file.FullName -Algorithm SHA256).Hash
    parts = @($parts)
  }
}
$manifest = [ordered]@{ version = $Version; files = @($files) }
$manifest | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $Out "manifest.json") -Encoding ASCII
