$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b21\cold-b21-start.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-cold-b21-start.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
try {
  Say ('POSTSTART begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ('POSTSTART boot=' + (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('HH:mm:ss') + ' session=' + (Get-Process -Id $PID).SessionId)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $uia = "$app\resources\pencraft-uia.exe"
  Say ('POSTSTART appExe=' + (Test-Path "$app\Pencraft.exe") + ' uiaExists=' + (Test-Path $uia) + ' uiaHash=' + (Get-FileHash $uia -Algorithm SHA256).Hash + ' uiaSize=' + (Get-Item $uia).Length)
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 10000
  Say ('POSTSTART fixtureBefore=' + [bool]$w)
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 2200
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.pre-cold-b21')) -Force }
  }
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
  $w2 = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  $traceMain = if (Test-Path (Join-Path $d 'trace.log')) { (Get-Item (Join-Path $d 'trace.log')).Length } else { -1 }
  $traceUia = if (Test-Path (Join-Path $d 'trace-uia.log')) { (Get-Item (Join-Path $d 'trace-uia.log')).Length } else { -1 }
  Say ('POSTSTART procs=' + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' uiaProcs=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + ' fixture=' + [bool]$w2 + ' traceMain=' + $traceMain + ' traceUia=' + $traceUia)
} catch { Say ('POSTSTART ERROR ' + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
