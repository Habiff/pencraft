$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b20'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b20\start-b20.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b20\runner-start-b20.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value ((Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') + ' ' + $l) -Encoding UTF8 }
try {
  Say ('STARTUP begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 9000
  Say ('STARTUP fixture=' + [bool]$w)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Say ('STARTUP appExe=' + (Test-Path "$app\Pencraft.exe") + ' uiaHash=' + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash)
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 1800
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
  $w2 = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  Say ('STARTUP procs=' + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' uiaProcs=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + ' fixture=' + [bool]$w2)
} catch { Say ('STARTUP ERROR ' + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
