$ErrorActionPreference = 'Continue'
$Log = 'C:\PencraftTest\logs\b17stress\dpi-set2.log'
Remove-Item $Log -ErrorAction SilentlyContinue
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Say ('DPI-SET2 begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
& C:\PencraftTest\b17stress\dpiops.ps1 -Cmd 'set,2' *>&1 | ForEach-Object { Say ('DPI ' + $_) }
