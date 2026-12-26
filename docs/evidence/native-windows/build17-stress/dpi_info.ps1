$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$Log = 'C:\PencraftTest\logs\b17stress\dpi-info.log'
Remove-Item $Log -ErrorAction SilentlyContinue
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Say ('DPI begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
& C:\PencraftTest\b17stress\dpiops.ps1 info *>&1 | ForEach-Object { Say ('DPI ' + $_) }
Say ('DPI adapters=' + @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue).Count + ' monitors=' + @(Get-CimInstance Win32_DesktopMonitor -ErrorAction SilentlyContinue).Count)
Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object { Say ('DPI video=' + $_.Name + ' status=' + $_.Status + ' current=' + $_.CurrentHorizontalResolution + 'x' + $_.CurrentVerticalResolution) }
