$ErrorActionPreference = 'Continue'
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$chainLog = 'C:\PencraftTest\logs\b21\chain.log'
Remove-Item $chainLog -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function Log([string]$m) { Add-Content -Path $chainLog -Value ((Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') + ' ' + $m) -Encoding UTF8 }
try {
  Log ('CHAIN begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Log ('CHAIN artifact uia=' + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + ' asar=' + (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash + ' ext=' + (Get-FileHash "$app\resources\extension\content.js" -Algorithm SHA256).Hash)
  $scripts = @(
    'b21_nohwnd_ambiguous.ps1',
    'b21_worker_gate.ps1',
    'b21_keyboard.ps1',
    'b21_late_close.ps1',
    'b21_edge8.ps1',
    'b21_hardening.ps1',
    'b21_mixed112.ps1',
    'b21_dpi_set1.ps1',
    'b21_start_app.ps1',
    'b21_notepad125.ps1',
    'b21_dpi_set0.ps1'
  )
  foreach ($s in $scripts) {
    $path = Join-Path 'C:\PencraftTest\b17stress' $s
    Log ("START $s exists=" + (Test-Path $path))
    $p = Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', $path -PassThru -Wait
    Log ("END $s exit=" + $p.ExitCode)
  }
  Log 'CHAIN_COMPLETE'
} catch { Log ('CHAIN ERROR ' + $_.Exception.Message) }
Set-Content -Path 'C:\PencraftTest\state.txt' -Value 'DONE' -Encoding ASCII
