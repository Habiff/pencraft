$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b19'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b19\boot.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b19\runner-boot.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
try {
  Say ("BOOT begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ("BOOT session=" + (Get-Process -Id $PID).SessionId)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $uia = "$app\resources\pencraft-uia.exe"
  Say ("BOOT uiaHash=" + (Get-FileHash $uia -Algorithm SHA256).Hash + " size=" + (Get-Item $uia).Length)
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 2500
  if ($null -eq $w) {
    Start-ScheduledTask -TaskName 'PencraftFixture' -ErrorAction SilentlyContinue
    $w = Find-NamedWindow 'Pencraft Editor Fixture' 15000
  }
  Say ("BOOT fixture=" + [bool]$w)
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 1500
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.boot')) -Force }
  }
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
  $w2 = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  Say ("BOOT procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " uiaProcs=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + " fixture=" + [bool]$w2)
} catch { Say ("ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
