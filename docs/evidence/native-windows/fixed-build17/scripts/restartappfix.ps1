$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$Log = 'C:\PencraftTest\logs\restartappfix.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W32RA {
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
}
"@
[void][W32RA]::SetProcessDpiAwarenessContext([IntPtr](-4))
try {
  Say ("RESTARTAPP begin " + (Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') + " screen=" + [W32RA]::GetSystemMetrics(0) + 'x' + [W32RA]::GetSystemMetrics(1))
  Get-Process Pencraft,pencraft-uia,notepad,powershell_ise -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 3
  $app = "$env:LOCALAPPDATA\Programs\Pencraft\Pencraft.exe"
  $env:PENCRAFT_TRACE = '1'
  Start-Process $app | Out-Null
  Start-Sleep -Seconds 16
  $p = Get-Process notepad -ErrorAction SilentlyContinue | Select-Object -First 1
  Say ("RESTARTAPP procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " sidecar=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)
} catch { Say ('RESTARTAPP ERR ' + $_.Exception.Message) }
State 'DONE'
