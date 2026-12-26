$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$LogDir = 'C:\PencraftTest\logs\b19'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b19\probe.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b19\runner-probe.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class QW32 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wParam, StringBuilder lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("kernel32.dll")] public static extern IntPtr OpenThread(uint access, bool inherit, uint tid);
  [DllImport("kernel32.dll")] public static extern uint SuspendThread(IntPtr h);
  [DllImport("kernel32.dll")] public static extern uint ResumeThread(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  public static string ControlTextAt(int x, int y) {
    POINT p; p.X = x; p.Y = y;
    var h = WindowFromPoint(p);
    if (h == IntPtr.Zero) return "";
    var sb = new StringBuilder(16384);
    SendMessage(h, 0x000D, (IntPtr)sb.Capacity, sb);
    return sb.ToString();
  }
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
  public static uint ThreadOf(IntPtr h) { uint pid; return GetWindowThreadProcessId(h, out pid); }
  public static int PidOf(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); return (int)pid; }
  public static void FocusNow(IntPtr h) {
    var fg = GetForegroundWindow(); uint pid; var ft = GetWindowThreadProcessId(fg, out pid); var cur = GetCurrentThreadId();
    bool attached = false;
    if (ft != 0 && ft != cur) attached = AttachThreadInput(cur, ft, true);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (attached) AttachThreadInput(cur, ft, false);
  }
  public static void FocusLater(IntPtr h, int ms) {
    var t = new System.Threading.Thread(() => { System.Threading.Thread.Sleep(ms); FocusNow(h); });
    t.IsBackground = true; t.Start();
  }
}
"@
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$DECOY = 'Decoy guard marker stays exact.'
function CardRect { return [QW32]::RectOf('Pencraft suggestion') }
function CardOpen { $r = CardRect; return ($r -ne '') }
function ReadEdA { return [QW32]::ControlTextAt(88, 137).Trim() }
function WaitCard([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 60 }
  return $false
}
function WaitClosed([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 100 }
  return $false
}
function SetEdA([string]$text) {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
    Start-Sleep -Milliseconds 150
    $r = Get-EditorRect 'Editor A'
    [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 300
    [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 300
    if ($text.Length -gt 0) { Set-Clipboard -Value $text; Start-Sleep -Milliseconds 120; [Ui]::Combo(0x11, 0x56) }
    Start-Sleep -Milliseconds 4200
    $deadline = (Get-Date).AddMilliseconds(6000)
    while ((Get-Date) -lt $deadline) { if ((ReadEdA) -eq $text) { return $true }; Start-Sleep -Milliseconds 200 }
  }
  return $false
}
function HoverAt([int]$x, [int]$y, [int]$ms) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
  [void](WaitClosed 1200)
  [Ui]::MoveAbs($x, $y)
  return (WaitCard $ms)
}
function ClickCard([string]$action) {
  $r = CardRect; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function InvokeCard([string]$prefix) {
  $h = [QW32]::ByTitle('Pencraft suggestion')
  if ($h -eq [IntPtr]::Zero) { return 'no-card' }
  for ($try=0; $try -lt 10; $try++) {
    try {
      $card = [System.Windows.Automation.AutomationElement]::FromHandle($h)
      $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
      $btns = $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
      foreach ($b in $btns) {
        try {
          $nm = $b.Current.Name
          if ($nm -like ($prefix + '*')) {
            $ip = $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
            $ip.Invoke()
            return $nm
          }
        } catch {}
      }
    } catch {}
    Start-Sleep -Milliseconds 200
  }
  return 'button-not-found'
}
function RotateTraces([string]$tag) {
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.' + $tag)) -Force }
  }
}
function DumpTraces([string]$tag, [string]$pattern, [int]$tail = 40) {
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Copy-Item $p (Join-Path 'C:\PencraftTest\logs\b19' ($tag + '-' + $f)) -Force }
  }
  $m = Join-Path $d 'trace.log'
  if (Test-Path $m) {
    $lines = Get-Content $m | Where-Object { $_ -match $pattern } | Select-Object -Last $tail
    foreach ($l in $lines) { Say ("TRACE-MAIN $l") }
  }
  $u = Join-Path $d 'trace-uia.log'
  if (Test-Path $u) {
    $lines = Get-Content $u | Where-Object { $_ -match 'focus_field|focus worker|restore|worker|set-active|field_changed|replace_span|native_edit|clear-active' } | Select-Object -Last $tail
    foreach ($l in $lines) { Say ("TRACE-UIA $l") }
  }
}
function Get-WpfEl {
  $h = [QW32]::ByTitle('Pencraft WPF Fixture')
  if ($h -eq [IntPtr]::Zero) { return $null }
  $win = [System.Windows.Automation.AutomationElement]::FromHandle($h)
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'WpfEditor')
  return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
function ReadWpf {
  try {
    $el = Get-WpfEl
    if ($el -eq $null) { return '<no-wpf>' }
    return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
  } catch { return ('<read-fail ' + $_.Exception.Message + '>') }
}
function WaitWpf([string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { $t = ReadWpf; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 150 }
  return (ReadWpf)
}
function Stop-WindowProc([IntPtr]$h) {
  if ($h -eq [IntPtr]::Zero) { return }
  $p = [QW32]::PidOf($h)
  if ($p -ne 0) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
}
try {
  Say ("PROBE begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ("PROBE session=" + (Get-Process -Id $PID).SessionId + " appVerFile=" + (Get-Item "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe").Length)
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  if ($null -eq $w) { Say 'PROBE FAIL fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle

  # ---------------- H3: WPF no-HWND field on current build ----------------
  Say '--- H3-WPF-NOHWND ---'
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\wpf_fixture.ps1' | Out-Null
  $wpfH = [IntPtr]::Zero
  $deadline = (Get-Date).AddMilliseconds(9000)
  while ((Get-Date) -lt $deadline) { $wpfH = [QW32]::ByTitle('Pencraft WPF Fixture'); if ($wpfH -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 200 }
  Say ("H3 wpfHwnd=" + $wpfH.ToInt64())
  if ($wpfH -ne [IntPtr]::Zero) {
    RotateTraces 'h3'
    Focus-Window $wpfH | Out-Null
    Start-Sleep -Milliseconds 300
    $el = Get-WpfEl
    if ($el -ne $null) {
      $r = $el.Current.BoundingRectangle
      Say ("H3 rect=" + [int]$r.X + "," + [int]$r.Y + "," + [int]$r.Width + "x" + [int]$r.Height + " preText=[" + (ReadWpf) + "]")
      [Ui]::Click([int]($r.X + 80), [int]($r.Y + 16))
      Start-Sleep -Milliseconds 4200
      Say ("H3 afterClick fg=" + ([Ui]::GetForegroundWindow()).ToInt64() + " wpfH=" + $wpfH.ToInt64() + " text=[" + (ReadWpf) + "]")
      $ur = [QW32]::RectOf('Pencraft underlines')
      Say ("H3 underline=[" + $ur + "] card=[" + (CardRect) + "]")
      $hx = [int]($r.X + 16); $hy = [int]($r.Y + 14)
      if ($ur -ne '') { $up = $ur.Split(','); $uq = $up[2].Split('x'); $hx = [int]$up[0] + 12; $hy = [int]$up[1] + [int]([int]$uq[1] / 2) }
      [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
      [Ui]::MoveAbs($hx, $hy)
      $open = WaitCard 5000
      Say ("H3 hover=" + $hx + "," + $hy + " cardOpen=" + $open + " card=[" + (CardRect) + "]")
      if ($open) {
        $clicked = ClickCard 'Accept'
        $t = WaitWpf $ACC 9000
        $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A); $u = WaitWpf $BASE 4000
        Say ("H3 RESULT clicked=" + $clicked + " exact=" + ($t -eq $ACC) + " closed=" + $cl + " undo=" + ($u -eq $BASE) + " text=[" + (ReadWpf) + "]")
      }
      DumpTraces 'h3' 'focus:|accept:|sentence:|hover|card:' 25
    } else { Say 'H3 FAIL wpf-element-not-found' }
  } else { Say 'H3 FAIL wpf-window-not-found' }
  Stop-WindowProc $wpfH
  Start-Sleep -Milliseconds 900
  $fw = Find-NamedWindow 'Pencraft Editor Fixture' 1500
  if ($null -ne $fw) { $script:fh = [IntPtr]$fw.Current.NativeWindowHandle }

  # ---------------- H2: foreign foreground during in-flight restore ----------------
  Say '--- H2-FOREIGN-FOREGROUND ---'
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\decoy.ps1' | Out-Null
  $decH = [IntPtr]::Zero
  $deadline = (Get-Date).AddMilliseconds(9000)
  while ((Get-Date) -lt $deadline) { $decH = [QW32]::ByTitle('Pencraft Decoy'); if ($decH -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 200 }
  Say ("H2 decoyHwnd=" + $decH.ToInt64() + " decoyText=[" + ([QW32]::ControlTextAt(300, 580)).Trim() + "]")
  $s = SetEdA $BASE
  $open = HoverAt 88 137 4200
  Say ("H2 setup=$s cardOpen=$open")
  if ($s -and $open -and ($decH -ne [IntPtr]::Zero)) {
    RotateTraces 'h2'
    $tid = [QW32]::ThreadOf($script:fh)
    $th = [QW32]::OpenThread(0x0002, $false, $tid)
    [void][QW32]::SuspendThread($th)
    [QW32]::FocusLater($decH, 400)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $inv = InvokeCard 'Accept'
    $invMs = $sw.ElapsedMilliseconds
    Start-Sleep -Milliseconds 1700
    [void][QW32]::ResumeThread($th)
    [void][QW32]::CloseHandle($th)
    Start-Sleep -Milliseconds 500
    $closed = WaitClosed 5000
    $ms = $sw.ElapsedMilliseconds
    Start-Sleep -Milliseconds 1200
    $a1 = ReadEdA
    $d1 = ([QW32]::ControlTextAt(300, 580)).Trim()
    $fg = ([Ui]::GetForegroundWindow()).ToInt64()
    Say ("H2 RESULT inv=[" + $inv + "] invMs=" + $invMs + " elapsedMs=" + $ms + " cardClosed=" + $closed + " edAUnchanged=" + ($a1 -eq $BASE) + " decoyUnchanged=" + ($d1 -eq $DECOY) + " fg=" + $fg + " textA=[" + $a1 + "] decoy=[" + $d1 + "]")
    DumpTraces 'h2' 'focus:|accept:|sentence:|reject' 30
  }
  Stop-WindowProc $decH
  Start-Sleep -Milliseconds 900

  # ---------------- H1: hung target forced timeout ----------------
  Say '--- H1-HUNG-TARGET ---'
  $fw = Find-NamedWindow 'Pencraft Editor Fixture' 1500
  if ($null -ne $fw) { $script:fh = [IntPtr]$fw.Current.NativeWindowHandle }
  $s = SetEdA $BASE
  $open = HoverAt 88 137 4200
  Say ("H1 setup=$s cardOpen=$open fh=" + $script:fh.ToInt64())
  if ($s -and $open) {
    RotateTraces 'h1'
    $tid = [QW32]::ThreadOf($script:fh)
    $th = [QW32]::OpenThread(0x0002, $false, $tid)
    [void][QW32]::SuspendThread($th)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    [void](ClickCard 'Accept')
    Start-Sleep -Milliseconds 8600
    [void][QW32]::ResumeThread($th)
    $resumeMs = $sw.ElapsedMilliseconds
    [void][QW32]::CloseHandle($th)
    Start-Sleep -Milliseconds 700
    $final = ReadEdA
    $closed = -not (CardOpen)
    $deadline = (Get-Date).AddMilliseconds(10000)
    while ((Get-Date) -lt $deadline) { $t = ReadEdA; if (($t -ne $BASE) -or (-not (CardOpen))) { break }; Start-Sleep -Milliseconds 200 }
    $final = ReadEdA
    $finalMs = $sw.ElapsedMilliseconds
    Start-Sleep -Milliseconds 1500
    $final2 = ReadEdA
    Say ("H1 RESULT resumeMs=" + $resumeMs + " finalMs=" + $finalMs + " textA=[" + $final + "] after1.5s=[" + $final2 + "] cardOpen=" + (CardOpen) + " exactTarget=" + ($final -eq $ACC) + " unchanged=" + ($final -eq $BASE))
    DumpTraces 'h1' 'focus:|accept:|sentence:|reject|error' 40
  }
  Say ("PROBE done " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
} catch { Say ("PROBE ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
