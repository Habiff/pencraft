$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogFile = 'C:\PencraftTest\logs\b17stress\start-clean.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 2200
Remove-Item Env:PENCRAFT_TRACE -ErrorAction SilentlyContinue
$app = "$env:LOCALAPPDATA\Programs\Pencraft\Pencraft.exe"
Start-Process $app | Out-Null
Start-Sleep -Seconds 12
Say ("START-CLEAN procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " sidecar=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + " trace=" + (Test-Path "$env:APPDATA\Pencraft\trace.log"))
State 'DONE'
