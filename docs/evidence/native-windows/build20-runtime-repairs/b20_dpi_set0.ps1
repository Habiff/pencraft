$ErrorActionPreference = 'Continue'
$LogDir = 'C:\PencraftTest\logs\b20'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = 'C:\PencraftTest\logs\b20\dpi-set0.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Say ('DPI-SET0 begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
& C:\PencraftTest\b17stress\dpiops.ps1 -Cmd 'set,0' *>&1 | ForEach-Object { Say ('DPI ' + $_) }
& C:\PencraftTest\b17stress\dpiops.ps1 -Cmd 'info' *>&1 | ForEach-Object { Say ('DPIINFO ' + $_) }
State 'DONE'
