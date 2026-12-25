$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$Log = 'C:\PencraftTest\logs\installfix.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W32I {
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
}
"@
[void][W32I]::SetProcessDpiAwarenessContext([IntPtr](-4))
try {
  Say ("FIXINSTALL begin " + (Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') + " screen=" + [W32I]::GetSystemMetrics(0) + 'x' + [W32I]::GetSystemMetrics(1))
  Get-Process Pencraft,pencraft-uia,notepad,powershell_ise -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest -UseBasicParsing -Uri http://10.0.2.2:8080/Pencraft-Setup-fixed.exe -OutFile C:\PencraftTest\Pencraft-Setup-fixed.exe
  $ih = (Get-FileHash C:\PencraftTest\Pencraft-Setup-fixed.exe -Algorithm SHA256).Hash.ToLower()
  Say ("FIXINSTALL download sha=$ih size=" + (Get-Item C:\PencraftTest\Pencraft-Setup-fixed.exe).Length + " expected=eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00 match=" + ($ih -eq 'eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00'))
  $p = Start-Process -FilePath 'C:\PencraftTest\Pencraft-Setup-fixed.exe' -ArgumentList '/S' -PassThru -Wait
  Say ("FIXINSTALL exit=" + $p.ExitCode)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Say ("FIXINSTALL uia sha=" + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash.ToLower() + " size=" + (Get-Item "$app\resources\pencraft-uia.exe").Length)
  Say ("FIXINSTALL asar sha=" + (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash.ToLower() + " size=" + (Get-Item "$app\resources\app.asar").Length + " exe=" + (Test-Path "$app\Pencraft.exe"))
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 15
  Say ("FIXINSTALL procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " sidecar=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)
} catch { Say ('FIXINSTALL ERR ' + $_.Exception.Message) }
State 'DONE'
