$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b21\hardening-b21.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-hardening-b21.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $LogFile -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class HW {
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
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void ClickAtLater(int x, int y, int ms) {
    var t = new System.Threading.Thread(() => {
      System.Threading.Thread.Sleep(ms);
      SetCursorPos(x, y); System.Threading.Thread.Sleep(70);
      mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(40);
      mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
    });
    t.IsBackground = true; t.Start();
  }
  public static void ResumeLater(IntPtr h, int ms) {
    var t = new System.Threading.Thread(() => { System.Threading.Thread.Sleep(ms); ResumeThread(h); });
    t.IsBackground = true; t.Start();
  }
}
"@
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$DECOY = 'Decoy guard marker stays exact.'
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if($ok){'PASS'}else{'FAIL'}) + " " + $detail)
}
function CardRect { return [HW]::RectOf('Pencraft suggestion') }
function CardOpen { $r = CardRect; return ($r -ne '') }
function ReadEdA { return [HW]::ControlTextAt(88, 137).Trim() }
function WaitCard([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 60 }; return $false }
function WaitClosed([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 100 }; return $false }
function WaitEdA([string]$expect, [int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if ((ReadEdA) -eq $expect) { return $true }; Start-Sleep -Milliseconds 140 }; return ((ReadEdA) -eq $expect) }
function SetEdA([string]$text) {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
    Start-Sleep -Milliseconds 150
    $r = Get-EditorRect 'Editor A'
    [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 300
    [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 300
    if ($text.Length -gt 0) { Set-Clipboard -Value $text; Start-Sleep -Milliseconds 120; [Ui]::Combo(0x11, 0x56) }
    Start-Sleep -Milliseconds 4200
    if (WaitEdA $text 6000) { return $true }
  }
  return $false
}
function HoverFresh([int]$x, [int]$y, [int]$ms) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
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
  $h = [HW]::ByTitle('Pencraft suggestion')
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
function Stop-WindowProc([IntPtr]$h) {
  if ($h -eq [IntPtr]::Zero) { return }
  $p = [HW]::PidOf($h)
  if ($p -ne 0) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
}
function KillHelpers {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'wpf_fixture\.ps1|decoy\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 600
}
function WaitTitle([string]$title, [int]$ms) {
  $d = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $d) { $h = [HW]::ByTitle($title); if ($h -ne [IntPtr]::Zero) { return $h }; Start-Sleep -Milliseconds 200 }
  return [HW]::ByTitle($title)
}
function RotateTraces([string]$tag) {
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.' + $tag)) -Force }
  }
}
function DumpTraces([string]$tag, [string]$mainPattern = 'focus:|accept:|sentence:|reject') {
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Copy-Item $p (Join-Path 'C:\PencraftTest\logs\b21' ($tag + '-' + $f)) -Force }
  }
  $m = Join-Path $d 'trace.log'
  if (Test-Path $m) { Get-Content $m | Where-Object { $_ -match $mainPattern } | Select-Object -Last 30 | ForEach-Object { Say ("TRACE-MAIN $tag $_") } }
  $u = Join-Path $d 'trace-uia.log'
  if (Test-Path $u) { Get-Content $u | Where-Object { $_ -match 'focus_field|focus worker|restore|set-active|clear-active|replace_span|native_edit|readtext|span' } | Select-Object -Last 30 | ForEach-Object { Say ("TRACE-UIA $tag $_") } }
}
function Get-WpfEl {
  $h = [HW]::ByTitle('Pencraft WPF Fixture')
  if ($h -eq [IntPtr]::Zero) { return $null }
  $win = [System.Windows.Automation.AutomationElement]::FromHandle($h)
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
function ReadWpf {
  try {
    $el = Get-WpfEl
    if ($el -eq $null) { return '<no-wpf>' }
    return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
  } catch { return ('<fail ' + $_.Exception.Message + '>') }
}
function WaitWpf([string]$expect, [int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { $t = ReadWpf; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 150 }; return (ReadWpf) }
function TraceNum([string]$path, [string]$pattern, [string]$field) {
  if (-not (Test-Path $path)) { return '' }
  $line = Get-Content $path | Where-Object { $_ -match $pattern } | Select-Object -Last 1
  if (-not $line) { return '' }
  if ($line -match ('"' + $field + '":(\d+)')) { return $Matches[1] }
  return ''
}
try {
  Say ("B21-HARDENING begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ("HARDENING artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("HARDENING session=" + (Get-Process -Id $PID).SessionId + " uiaSize=" + (Get-Item "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe").Length)
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'HARDENING FAIL fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle

  # ---------------- B0 baseline ----------------
  KillHelpers
  Say 'PHASE B0 begin'
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $b0ok = $false; $b0detail = "setup=$s card=$open"
  if ($s -and $open) {
    [void](ClickCard 'Accept')
    $exact = WaitEdA $ACC 9000; $cl = WaitClosed 4000
    Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A); $undo = WaitEdA $BASE 4000
    $b0ok = $exact -and $cl -and $undo
    $b0detail = "exact=$exact closed=$cl undo=$undo text=[$(ReadEdA)]"
  }
  Record 'B0-warm-baseline' $b0ok $b0detail
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300

  # ---------------- B1 WPF no-HWND field ----------------
  Say 'PHASE B1-wpf begin'
  KillHelpers
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\wpf_fixture.ps1' | Out-Null
  $wpfH = WaitTitle 'Pencraft WPF Fixture' 30000
  $wpfOk = $false; $wpfDetail = "hwnd=$($wpfH.ToInt64())"
  if ($wpfH -ne [IntPtr]::Zero) {
    Start-Sleep -Milliseconds 1800
    RotateTraces 'b3'
    Focus-Window $wpfH | Out-Null
    Start-Sleep -Milliseconds 400
    $el = $null
    for ($i=0; $i -lt 50; $i++) { $el = Get-WpfEl; if ($el -ne $null) { break }; Start-Sleep -Milliseconds 250 }
    if ($el -ne $null) {
      $r = $el.Current.BoundingRectangle
      $native = $el.Current.NativeWindowHandle
      $wpfDetail = "controlHwnd=$native rect=" + [int]$r.X + "," + [int]$r.Y + "," + [int]$r.Width + "x" + [int]$r.Height
      [Ui]::Click([int]($r.X + 80), [int]($r.Y + 16))
      Start-Sleep -Milliseconds 4500
      $hx = [int]($r.X + 14); $hy = [int]($r.Y + 14)
      [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
      [Ui]::MoveAbs($hx, $hy)
      $openW = WaitCard 4000
      if (-not $openW) {
        for ($oy = 8; $oy -le 28 -and -not $openW; $oy += 5) {
          for ($ox = 8; $ox -le 100 -and -not $openW; $ox += 6) {
            [Ui]::MoveAbs([int]($r.X + $ox), [int]($r.Y + $oy))
            if (WaitCard 900) { $openW = $true; $hx = [int]($r.X + $ox); $hy = [int]($r.Y + $oy) }
          }
        }
      }
      if ($openW) {
        [void](ClickCard 'Accept')
        $t = WaitWpf $ACC 9000; $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A); $u = WaitWpf $BASE 4000
        $wpfOk = ($t -eq $ACC) -and $cl -and ($u -eq $BASE)
        $wpfDetail += " hover=$hx,$hy exact=$($t -eq $ACC) closed=$cl undo=$($u -eq $BASE) text=[$(ReadWpf)]"
      } else { $wpfDetail += ' card-not-open' }
    } else { $wpfDetail += ' element-not-found' }
    DumpTraces 'b3'
    KillHelpers
  } else { $wpfDetail += ' window-not-found' }
  Record 'B1-wpf-nohwnd' $wpfOk $wpfDetail
  $fw = Find-NamedWindow 'Pencraft Editor Fixture' 2000
  if ($null -ne $fw) { $script:fh = [IntPtr]$fw.Current.NativeWindowHandle }

  # ---------------- B2 foreign foreground during in-flight restore ----------------
  Say 'PHASE B2 begin'
  KillHelpers
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\decoy.ps1' | Out-Null
  $decH = WaitTitle 'Pencraft Decoy' 30000
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $h2ok = $false; $h2detail = "setup=$s card=$open decoy=$($decH.ToInt64())"
  if ($s -and $open -and ($decH -ne [IntPtr]::Zero)) {
    RotateTraces 'b2'
    $cardH = [HW]::ByTitle('Pencraft suggestion')
    [HW]::FocusNow($cardH); Start-Sleep -Milliseconds 150
    $tid = [HW]::ThreadOf($script:fh)
    $th = [HW]::OpenThread(0x0002, $false, $tid)
    [void][HW]::SuspendThread($th)
    [HW]::ResumeLater($th, 1900)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    [void](ClickCard 'Accept')
    $inv = 'mouse-card'
    # A real click on the topmost decoy at +450 ms is how a user switches to
    # another app while the card action waits for the hung target to resume.
    Start-Sleep -Milliseconds 160
    [HW]::ClickAtLater(300, 580, 450)
    Start-Sleep -Milliseconds 2300
    [void][HW]::ResumeThread($th)
    [void][HW]::CloseHandle($th)
    Start-Sleep -Milliseconds 600
    $closed = WaitClosed 5000
    $ms = $sw.ElapsedMilliseconds
    Start-Sleep -Milliseconds 1200
    $a1 = ReadEdA
    $d1 = ([HW]::ControlTextAt(300, 580)).Trim()
    DumpTraces 'b2'
    $mLog = 'C:\PencraftTest\logs\b21\b2-trace.log'
    $uLog = 'C:\PencraftTest\logs\b21\b2-trace-uia.log'
    $hasReject = $false
    if (Test-Path $mLog) { $hasReject = [bool](Get-Content $mLog | Where-Object { $_ -match 'accept:reject|focus:uia-result.*"ok":false|focus:uia-error' }) }
    $uReason = ''
    if (Test-Path $uLog) { $uLine = Get-Content $uLog | Where-Object { $_ -match 'focus_field.*(field_changed|result=False|result=True)' } | Select-Object -Last 1; if ($uLine) { $uReason = $uLine.Trim() } }
    $h2ok = ($a1 -eq $BASE) -and ($d1 -eq $DECOY) -and $hasReject
    $h2detail = "inv=[$inv] elapsedMs=$ms cardClosed=$closed edAUnchanged=$($a1 -eq $BASE) decoyUnchanged=$($d1 -eq $DECOY) rejectTraced=$hasReject uia=[$uReason] decoy=[$d1]"
  }
  Record 'B2-foreign-foreground-refusal' $h2ok $h2detail
  KillHelpers
  $fw = Find-NamedWindow 'Pencraft Editor Fixture' 2000
  if ($null -ne $fw) { $script:fh = [IntPtr]$fw.Current.NativeWindowHandle }

  # ---------------- B3(a) hung target forced timeout and recovery ----------------
  Say 'PHASE B3a begin'
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $h1ok = $false; $h1detail = "setup=$s card=$open"
  if ($s -and $open) {
    RotateTraces 'b3hung'
    # Card owns foreground (as after a UIA card activation) so the action must
    # restore the original field while that field's UI thread is suspended.
    $cardH = [HW]::ByTitle('Pencraft suggestion')
    [HW]::FocusNow($cardH); Start-Sleep -Milliseconds 150
    $tid = [HW]::ThreadOf($script:fh)
    $th = [HW]::OpenThread(0x0002, $false, $tid)
    [void][HW]::SuspendThread($th)
    [HW]::ResumeLater($th, 8600)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    [void](ClickCard 'Accept')
    $inv = 'mouse-card-focused'
    Start-Sleep -Milliseconds 9200
    [void][HW]::ResumeThread($th)
    $resumeMs = $sw.ElapsedMilliseconds
    [void][HW]::CloseHandle($th)
    Start-Sleep -Milliseconds 700
    $afterResume = ReadEdA
    Start-Sleep -Milliseconds 1500
    $later = ReadEdA
    DumpTraces 'b3hung' 'focus:|accept:|sentence:|reject|error'
    $mLog = 'C:\PencraftTest\logs\b21\b3hung-trace.log'
    $uLog = 'C:\PencraftTest\logs\b21\b3hung-trace-uia.log'
    $uiaMs = TraceNum $mLog 'focus:uia-result' 'ms'
    $uiaOk = ''
    if (Test-Path $mLog) { $l = Get-Content $mLog | Where-Object { $_ -match 'focus:uia-result' } | Select-Object -Last 1; if ($l -and $l -match '"ok":(true|false)') { $uiaOk = $Matches[1] } }
    $actionMs = TraceNum $mLog 'action:accept:result' 'ms'
    $helperFallback = $false
    if (Test-Path $mLog) { $helperFallback = [bool](Get-Content $mLog | Where-Object { $_ -match 'focus:helper-result' }) }
    $uiaTimeout = $false
    if (Test-Path $mLog) { $uiaTimeout = [bool](Get-Content $mLog | Where-Object { $_ -match 'focus:uia-error' }) }
    $restoreElapsed = ''
    $workerAbandoned = $false
    $workerDone = ''
    if (Test-Path $uLog) {
      $rl = Get-Content $uLog | Where-Object { $_ -match 'restore failed elapsed=' } | Select-Object -Last 1
      if ($rl -and $rl -match 'restore failed elapsed=(\d+)') { $restoreElapsed = $Matches[1] }
      $workerAbandoned = [bool](Get-Content $uLog | Where-Object { $_ -match 'focus worker abandoned' })
      $wd = Get-Content $uLog | Where-Object { $_ -match 'focus worker done' } | Select-Object -Last 1
      if ($wd) { $workerDone = $wd.Trim() }
    }
    $bounded = ($uiaMs -ne '') -and ([int]$uiaMs -lt 5000)
    $unresponsive = $false
    if (Test-Path $uLog) { $unresponsive = [bool](Get-Content $uLog | Where-Object { $_ -match 'target-unresponsive' }) }
    $h1ok = ($afterResume -eq $BASE) -and ($later -eq $BASE) -and ($uiaOk -eq 'false') -and $bounded -and (-not $helperFallback) -and (-not $uiaTimeout) -and $unresponsive
    $h1detail = "inv=[$inv] resumeMs=$resumeMs uiaMs=$uiaMs uiaOk=[$uiaOk] actionMs=$actionMs helperFallback=$helperFallback uiaTimeout=$uiaTimeout unresponsiveProbe=$unresponsive restoreElapsed=$restoreElapsed workerAbandoned=$workerAbandoned afterResume=[$afterResume] later=[$later] workerDone=[$workerDone]"
  }
  Record 'B3-hung-target-bounded-fail-closed' $h1ok $h1detail
  Start-Sleep -Milliseconds 1500

  # ---------------- B3(b) hung target: no late edit after main timeout ----------------
  Say 'PHASE B3b begin'
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $h3ok = $false; $h3detail = "setup=$s card=$open"
  if ($s -and $open) {
    RotateTraces 'b3late'
    $tid = [HW]::ThreadOf($script:fh)
    $th = [HW]::OpenThread(0x0002, $false, $tid)
    [void][HW]::SuspendThread($th)
    [HW]::ResumeLater($th, 8600)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    [void](ClickCard 'Accept')
    Start-Sleep -Milliseconds 9200
    [void][HW]::ResumeThread($th)
    $resumeMs = $sw.ElapsedMilliseconds
    [void][HW]::CloseHandle($th)
    Start-Sleep -Milliseconds 900
    $afterResume = ReadEdA
    Start-Sleep -Milliseconds 1800
    $later = ReadEdA
    DumpTraces 'b3late' 'focus:|accept:|sentence:|reject|error|timeout'
    $mLog = 'C:\PencraftTest\logs\b21\b3late-trace.log'
    $uLog = 'C:\PencraftTest\logs\b21\b3late-trace-uia.log'
    $replaceTimeout = $false; $mainFail = $false; $lateWrite = $false; $uiaOk = ''; $uiaMs = ''
    if (Test-Path $mLog) {
      $replaceTimeout = [bool](Get-Content $mLog | Where-Object { $_ -match '"event":"timeout".*"cmd":"replace_span"' })
      $mainFail = [bool](Get-Content $mLog | Where-Object { $_ -match 'accept:live-accept-result.*"ok":false' })
      $l = Get-Content $mLog | Where-Object { $_ -match 'focus:uia-result' } | Select-Object -Last 1
      if ($l -and $l -match '"ok":(true|false)') { $uiaOk = $Matches[1] }
      $uiaMs = TraceNum $mLog 'focus:uia-result' 'ms'
    }
    if (Test-Path $uLog) {
      $lateWrite = [bool](Get-Content $uLog | Where-Object { $_ -match 'native_edit replace sent=True|replace_span done.*via=(native_edit|textpattern|value).*ok=True' })
    }
    $h3ok = ($afterResume -eq $BASE) -and ($later -eq $BASE) -and $mainFail -and (-not $lateWrite) -and ($resumeMs -gt 8000)
    $h3detail = "resumeMs=$resumeMs focusOk=[$uiaOk] focusMs=$uiaMs replaceTimeout=$replaceTimeout mainFail=$mainFail lateWrite=$lateWrite afterResume=[$afterResume] later=[$later]"
  }
  Record 'B3b-hung-target-late-edit-refused' $h3ok $h3detail
  Start-Sleep -Milliseconds 1500
  # recovery: the sidecar must still answer and edit after the abandoned worker finishes
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 5000
  $recOk = $false; $recDetail = "setup=$s card=$open"
  if ($s -and $open) {
    [void](ClickCard 'Fix')
    $exact = WaitEdA $FIX 9000; $cl = WaitClosed 4000
    Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A); $undo = WaitEdA $BASE 4000
    $recOk = $exact -and $cl -and $undo
    $recDetail = "exact=$exact closed=$cl undo=$undo text=[$(ReadEdA)]"
  }
  Record 'B3-recovery-after-timeout' $recOk $recDetail
  Say ("B21-HARDENING SUMMARY checks_passed=$($script:pass) checks_failed=$($script:fail)")
} catch { Say ("ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
