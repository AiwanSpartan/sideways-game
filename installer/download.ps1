# Run by SIDEWAYS-Setup.exe. Downloads the game piece by piece and puts it together.
# If it is stopped (lost Wi-Fi, PC turned off), running the installer again carries on.
param(
  [Parameter(Mandatory)][string]$Base,       # web folder holding the pieces
  [Parameter(Mandatory)][string]$Manifest,
  [Parameter(Mandatory)][string]$Dir,
  [string]$Curl = "curl.exe"
)
$ErrorActionPreference = "Stop"
$list = Get-Content $Manifest -Raw | ConvertFrom-Json
$temp = Join-Path $Dir "download"
New-Item -ItemType Directory $temp -Force | Out-Null
$total = [double](($list.files | ForEach-Object { $_.parts } | Measure-Object bytes -Sum).Sum)
$script:done = [double]0

function Same($path, $file) {
  (Test-Path $path) -and ((Get-Item $path).Length -eq $file.bytes) -and ((Get-FileHash $path -Algorithm SHA256).Hash -eq $file.sha256)
}

# How much room is still needed: the files to fetch plus one piece on its way.
function Check-Space($need) {
  try { $free = (New-Object IO.DriveInfo ([IO.Path]::GetPathRoot((Resolve-Path $Dir).Path))).AvailableFreeSpace } catch { return }
  if ($free -lt $need) { throw ("Not enough space on the drive: {0:N1} GB needed, {1:N1} GB free." -f ($need / 1GB), ($free / 1GB)) }
}

function Get-Piece($part) {
  $path = Join-Path $temp $part.name
  for ($try = 1; $try -le 20; $try++) {
    if ((Test-Path $path) -and (Get-Item $path).Length -eq $part.bytes) {
      if ((Get-FileHash $path -Algorithm SHA256).Hash -eq $part.sha256) { return $path }
      Remove-Item $path
    }
    # -C - carries on from however much of the piece is already here.
    & $Curl -L -f --progress-bar --connect-timeout 30 --speed-limit 1000 --speed-time 60 -C - -o $path "$Base/$($part.name)"
    if ($LASTEXITCODE -eq 0 -and (Get-Item $path).Length -ge $part.bytes) {
      if ((Get-FileHash $path -Algorithm SHA256).Hash -eq $part.sha256) { return $path }
      Remove-Item $path
    } else {
      Write-Host "The connection dropped. Trying again..."
      Start-Sleep -Seconds ([Math]::Min(30, $try * 3))
    }
  }
  throw "Could not download $($part.name). Check your internet, then run the installer again."
}

try {
  Write-Host ("Downloading SIDEWAYS {0}: {1:N1} GB. You can close this and run the installer again later.`n" -f $list.version, ($total / 1GB))
  $todo = @()
  foreach ($file in $list.files) {
    $target = Join-Path $Dir $file.path
    if (Same $target $file) { $script:done += ($file.parts | Measure-Object bytes -Sum).Sum } else { $todo += $file }
  }
  if ($todo.Count) { Check-Space (($todo | Measure-Object bytes -Sum).Sum + 1.2GB) }
  foreach ($file in $todo) {
    $target = Join-Path $Dir $file.path
    $new = "$target.new"
    $mark = "$target.done"   # how many pieces are already inside the .new file
    New-Item -ItemType Directory (Split-Path $target) -Force | Out-Null
    $have = 0
    if ((Test-Path $new) -and (Test-Path $mark)) {
      $saved = @((Get-Content $mark) -split " ")
      if ($saved[1] -eq $file.sha256) { $have = [int]$saved[0] }
    }
    $length = [long]0
    for ($i = 0; $i -lt $have; $i++) { $length += $file.parts[$i].raw; $script:done += $file.parts[$i].bytes }
    $out = [IO.File]::Open($new, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::Write)
    try {
      $out.SetLength($length)     # drop a half-written piece
      $null = $out.Seek(0, [IO.SeekOrigin]::End)
      for ($i = $have; $i -lt $file.parts.Count; $i++) {
        $part = $file.parts[$i]
        Write-Host ("{0:P0} done. Getting {1}" -f ($script:done / $total), $part.name)
        $path = Get-Piece $part
        $from = [IO.File]::OpenRead($path)
        $gz = New-Object IO.Compression.GZipStream($from, [IO.Compression.CompressionMode]::Decompress)
        $gz.CopyTo($out, 4MB)
        $gz.Dispose(); $from.Dispose()
        $out.Flush($true)
        Set-Content $mark "$($i + 1) $($file.sha256)"
        Remove-Item $path
        $script:done += $part.bytes
      }
    } finally { $out.Dispose() }
    Write-Host "Checking $($file.path)..."
    if (-not (Same $new $file)) {
      Remove-Item $new, $mark -Force
      throw "$($file.path) did not arrive in one piece. Run the installer again."
    }
    Move-Item $new $target -Force
    Remove-Item $mark -Force
  }
  Remove-Item $temp -Recurse -Force
  Write-Host "`nAll downloaded."
  exit 0
} catch {
  Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Nothing is lost: run the installer again and it carries on."
  Start-Sleep -Seconds 15
  exit 1
}
