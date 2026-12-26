$ErrorActionPreference = 'Continue'
$Log = 'C:\PencraftTest\logs\b17stress\final-state.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
try {
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $os = Get-CimInstance Win32_OperatingSystem
  Say ('FINAL time=' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ') + ' boot=' + $os.LastBootUpTime.ToString('HH:mm:ss') + ' session=' + (Get-Process -Id $PID).SessionId)
  Say ('FINAL appExe=' + (Test-Path "$app\Pencraft.exe") + ' uiaHash=' + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + ' asarHash=' + (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash)
  Say ('FINAL procs=' + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' sidecar=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + ' fixture=' + @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*editor.ps1*' }).Count + ' explorer=' + @(Get-Process explorer -ErrorAction SilentlyContinue).Count)
  Say ('FINAL task=' + (Get-ScheduledTask -TaskName 'PencraftStressRun').State + ' adapters=' + @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue).Count + ' monitors=' + @(Get-CimInstance Win32_DesktopMonitor -ErrorAction SilentlyContinue).Count)
  & C:\PencraftTest\b17stress\dpiops.ps1 info *>&1 | ForEach-Object { Say ('FINAL ' + $_) }
  Say ('FINAL display=' + (Get-CimInstance Win32_VideoController | Select-Object -First 1).CurrentHorizontalResolution + 'x' + (Get-CimInstance Win32_VideoController | Select-Object -First 1).CurrentVerticalResolution)
} catch { Say ('FINAL ERROR ' + $_.Exception.Message) }
State 'DONE'
