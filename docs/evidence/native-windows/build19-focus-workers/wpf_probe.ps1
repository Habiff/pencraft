$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$LogFile = 'C:\PencraftTest\logs\b19\wpf-probe.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b19\runner-wpf-probe.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WP {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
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
  public static string RectOf(string title) {
    var h = ByTitle(title);
    if (h == IntPtr.Zero || !IsWindowVisible(h)) return "";
    RECT r; GetWindowRect(h, out r);
    if ((r.R - r.L) <= 0) return "";
    return r.L + "," + r.T + "," + (r.R - r.L) + "x" + (r.B - r.T);
  }
  public static int PidOf(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); return (int)pid; }
}
"@
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
function CardRect { return [WP]::RectOf('Pencraft suggestion') }
function CardOpen { return ((CardRect) -ne '') }
function WaitCard([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 60 }; return $false }
function WaitClosed([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 100 }; return $false }
function GetWpfWin { $h = [WP]::ByTitle('Pencraft WPF Fixture'); if ($h -eq [IntPtr]::Zero) { return $null }; return [System.Windows.Automation.AutomationElement]::FromHandle($h) }
function GetWpfEl {
  $win = GetWpfWin
  if ($win -eq $null) { return $null }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
function ReadWpf {
  try { $el = GetWpfEl; if ($el -eq $null) { return '<no-wpf>' }; return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { return ('<fail ' + $_.Exception.Message + '>') }
}
function WaitWpf([string]$expect, [int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { $t = ReadWpf; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 150 }; return (ReadWpf) }
function ClickCard([string]$action) {
  $r = CardRect; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function DumpTraces([string]$tag) {
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) { $p = Join-Path $d $f; if (Test-Path $p) { Copy-Item $p (Join-Path 'C:\PencraftTest\logs\b19' ($tag + '-' + $f)) -Force } }
  $u = Join-Path $d 'trace-uia.log'
  if (Test-Path $u) { Get-Content $u | Where-Object { $_ -match 'focus_field|restore|set-active|clear-active|replace_span|native_edit|readtext|span' } | Select-Object -Last 30 | ForEach-Object { Say ("UIA " + $_) } }
  $m = Join-Path $d 'trace.log'
  if (Test-Path $m) { Get-Content $m | Where-Object { $_ -match 'focus:|accept:|sentence:|reject' } | Select-Object -Last 25 | ForEach-Object { Say ("MAIN " + $_) } }
}
try {
  Say ("WPF-PROBE begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $old = [WP]::ByTitle('Pencraft WPF Fixture')
  if ($old -ne [IntPtr]::Zero) { Stop-Process -Id ([WP]::PidOf($old)) -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 700 }
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\wpf_fixture.ps1' | Out-Null
  $h = [IntPtr]::Zero
  $deadline = (Get-Date).AddMilliseconds(9000)
  while ((Get-Date) -lt $deadline) { $h = [WP]::ByTitle('Pencraft WPF Fixture'); if ($h -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 200 }
  Say ("wpfHwnd=" + $h.ToInt64() + " pid=" + [WP]::PidOf($h))
  if ($h -eq [IntPtr]::Zero) { Say 'FAIL no-window'; State 'DONE'; Stop-Transcript; exit }
  Start-Sleep -Milliseconds 1800
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) { $p = Join-Path $d $f; if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.wpftest')) -Force } }
  Focus-Window $h | Out-Null
  Start-Sleep -Milliseconds 400
  $el = GetWpfEl
  if ($el -eq $null) { Say 'FAIL no-edit'; State 'DONE'; Stop-Transcript; exit }
  $r = $el.Current.BoundingRectangle
  Say ("rect=" + [int]$r.X + "," + [int]$r.Y + "," + [int]$r.Width + "x" + [int]$r.Height + " hwnd=" + $el.Current.NativeWindowHandle + " pre=[" + (ReadWpf) + "]")
  [Ui]::Click([int]($r.X + 80), [int]($r.Y + 16))
  Start-Sleep -Milliseconds 4500
  $ur = [WP]::RectOf('Pencraft underlines')
  Say ("afterClick fg=" + ([Ui]::GetForegroundWindow()).ToInt64() + " underline=[" + $ur + "] card=[" + (CardRect) + "] text=[" + (ReadWpf) + "]")
  $hx = [int]($r.X + 14); $hy = [int]($r.Y + 14)
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
  [Ui]::MoveAbs($hx, $hy)
  $open = WaitCard 4000
  if (-not $open) {
    for ($oy = 8; $oy -le 28 -and -not $open; $oy += 5) {
      for ($ox = 8; $ox -le 100 -and -not $open; $ox += 6) {
        [Ui]::MoveAbs([int]($r.X + $ox), [int]($r.Y + $oy))
        if (WaitCard 900) { $open = $true; $hx = [int]($r.X + $ox); $hy = [int]($r.Y + $oy) }
      }
    }
  }
  Say ("hover=" + $hx + "," + $hy + " cardOpen=" + $open + " card=[" + (CardRect) + "]")
  if ($open) {
    $clicked = ClickCard 'Accept'
    $t = WaitWpf $ACC 9000
    $cl = WaitClosed 4000
    Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A); $u = WaitWpf $BASE 4000
    Say ("RESULT clicked=" + $clicked + " exact=" + ($t -eq $ACC) + " closed=" + $cl + " undo=" + ($u -eq $BASE) + " text=[" + (ReadWpf) + "]")
  }
  DumpTraces 'wpf'
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
