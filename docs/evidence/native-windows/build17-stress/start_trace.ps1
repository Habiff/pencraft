$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
Say ('TRACE-RESTART begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
$d = "$env:APPDATA\Pencraft"
Get-Process Pencraft -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 2200
foreach ($f in @('trace.log','trace-uia.log')) {
  $p = Join-Path $d $f
  if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.pre-diag')) -Force }
}
$env:PENCRAFT_TRACE = '1'
$exe = "$env:LOCALAPPDATA\Programs\Pencraft\Pencraft.exe"
Start-Process -FilePath $exe
Start-Sleep -Milliseconds 9000
Say ("TRACE-RESTART procs=" + (@(Get-Process Pencraft -ErrorAction SilentlyContinue).Count) + " sidecar=" + (@(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count))
foreach ($f in @('trace.log','trace-uia.log')) {
  $p = Join-Path $d $f
  if (Test-Path $p) { Say ("TRACE-RESTART file=$f size=" + (Get-Item $p).Length) } else { Say ("TRACE-RESTART missing=$f") }
}
State 'DONE'
