$ErrorActionPreference = 'Continue'
$log = 'C:\PencraftTest\logs\b19\final-state-r3.log'
$logDir = 'C:\PencraftTest\logs\b19'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Remove-Item $log -ErrorAction SilentlyContinue
function Say([string]$l) { Add-Content -Path $log -Value $l -Encoding UTF8 }
try {
  Say ('FINAL begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ('FINAL boot=' + (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToUniversalTime().ToString('o') + ' session=' + (Get-Process -Id $PID).SessionId)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $setup = 'C:\PencraftTest\b19\Pencraft-Setup-build19r3.exe'
  if (Test-Path $setup) {
    Say ('FINAL setup=' + (Get-FileHash $setup -Algorithm SHA256).Hash + ' size=' + (Get-Item $setup).Length)
  } else { Say 'FINAL setupMissing=True' }
  if (Test-Path "$app\resources\app.asar") { Say ('FINAL asar=' + (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash) } else { Say 'FINAL asarMissing=True' }
  if (Test-Path "$app\resources\pencraft-uia.exe") { Say ('FINAL uia=' + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + ' size=' + (Get-Item "$app\resources\pencraft-uia.exe").Length) } else { Say 'FINAL uiaMissing=True' }
  Say ('FINAL procs=' + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' uiaProcs=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + ' fixture=' + [bool](Get-Process | Where-Object { $_.MainWindowTitle -like '*Fixture*' }))
  Say ('FINAL task=' + (Get-ScheduledTask -TaskName 'PencraftStressRun').State + ' state=' + (Get-Content 'C:\PencraftTest\state.txt' -ErrorAction SilentlyContinue))
  if (Test-Path 'C:\PencraftTest\dpi_info.ps1') {
    & 'C:\PencraftTest\dpi_info.ps1' 2>&1 | ForEach-Object { Say ('FINAL dpiOut=' + $_) }
  } else { Say 'FINAL dpiScriptMissing=True' }
  $k = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
  Set-ItemProperty $k -Name AutoAdminLogon -Value '0'
  Remove-ItemProperty $k -Name DefaultPassword -ErrorAction SilentlyContinue
  Say ('FINAL autologonRestored=' + ((Get-ItemProperty $k).AutoAdminLogon -eq '0'))
  Say 'FINAL end'
} catch {
  Say ('FINAL ERROR ' + $_.Exception.Message)
}
