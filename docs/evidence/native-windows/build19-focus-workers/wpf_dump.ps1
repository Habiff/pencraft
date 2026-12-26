$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogFile = 'C:\PencraftTest\logs\b19\wpf-dump.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class DW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static IntPtr ByTitle(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.ToString() == title) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static int PidOf(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); return (int)pid; }
}
"@
try {
  Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $PID } | ForEach-Object {
    try { $cl = (Get-CimInstance Win32_Process -Filter ("ProcessId=" + $_.Id) -ErrorAction SilentlyContinue).CommandLine; if ($cl -match 'wpf_fixture|decoy\.ps1') { Say ("KILL old " + $_.Id + " " + $cl); Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue } } catch {}
  }
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\wpf_fixture.ps1' | Out-Null
  $h = [IntPtr]::Zero
  $deadline = (Get-Date).AddMilliseconds(9000)
  while ((Get-Date) -lt $deadline) { $h = [DW]::ByTitle('Pencraft WPF Fixture'); if ($h -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 200 }
  Say ("wpfHwnd=" + $h.ToInt64() + " pid=" + [DW]::PidOf($h))
  Start-Sleep -Milliseconds 1500
  if ($h -ne [IntPtr]::Zero) {
    Focus-Window $h | Out-Null
    Start-Sleep -Milliseconds 500
    $win = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    Say ("win name=[" + $win.Current.Name + "] class=[" + $win.Current.ClassName + "] type=" + $win.Current.ControlType.ProgrammaticName + " rect=" + $win.Current.BoundingRectangle)
    $all = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    Say ("descendants=" + $all.Count)
    foreach ($el in $all) {
      try {
        Say ("  el type=" + $el.Current.ControlType.ProgrammaticName + " name=[" + $el.Current.Name + "] aid=[" + $el.Current.AutomationId + "] hwnd=" + $el.Current.NativeWindowHandle + " focus=" + $el.Current.HasKeyboardFocus + " enabled=" + $el.Current.IsEnabled)
      } catch { Say ("  el err " + $_.Exception.Message) }
    }
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
    $ed = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
    Say ("editFound=" + ($ed -ne $null))
    if ($ed -ne $null) {
      $r = $ed.Current.BoundingRectangle
      Say ("editRect=" + $r.X + "," + $r.Y + "," + $r.Width + "x" + $r.Height + " hwnd=" + $ed.Current.NativeWindowHandle)
      try { Say ("value=[" + $ed.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value + "]") } catch { Say ("value err " + $_.Exception.Message) }
      try { Say ("text=[" + $ed.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(-1) + "]") } catch { Say ("text err " + $_.Exception.Message) }
    }
  }
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
