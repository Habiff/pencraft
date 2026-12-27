$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\worker-gate-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-worker-gate-b21.log -Append
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WG32 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wParam, StringBuilder lParam);
  public static string ControlTextAt(int x, int y) {
    POINT p; p.X = x; p.Y = y;
    var h = WindowFromPoint(p);
    if (h == IntPtr.Zero) return "";
    var sb = new StringBuilder(16384);
    SendMessage(h, 0x000D, (IntPtr)sb.Capacity, sb);
    return sb.ToString();
  }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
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
  public static void FocusNow(IntPtr h) {
    var fg = GetForegroundWindow(); uint pid; var ft = GetWindowThreadProcessId(fg, out pid); var cur = GetCurrentThreadId();
    bool attached = false;
    if (ft != 0 && ft != cur) attached = AttachThreadInput(cur, ft, true);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (attached) AttachThreadInput(cur, ft, false);
  }
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
$GATE = 'C:\PencraftTest\gate\focus.gate'
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
function CardRect { return [WG32]::RectOf('Pencraft suggestion') }
function CardOpen { return ((CardRect) -ne '') }
function ReadEdA { return [WG32]::ControlTextAt(88, 137).Trim() }
function WaitCard([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 60 }; return $false }
function WaitClosed([int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 100 }; return $false }
function WaitEdA([string]$expect, [int]$ms) { $d = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $d) { if ((ReadEdA) -eq $expect) { return $true }; Start-Sleep -Milliseconds 140 }; return ((ReadEdA) -eq $expect) }
function SetEdA([string]$text) {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    for ($t = 0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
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
function UiaTracePath { return (Join-Path $env:APPDATA 'Pencraft\trace-uia.log') }
function UiaTraceCount { $p = UiaTracePath; if (-not (Test-Path $p)) { return 0 }; return @(Get-Content $p -ErrorAction SilentlyContinue).Count }
function UiaTraceSince([int]$from) {
  $p = UiaTracePath
  if (-not (Test-Path $p)) { return @() }
  $all = @(Get-Content $p -ErrorAction SilentlyContinue)
  if ($all.Count -le $from) { return @() }
  return $all[$from..($all.Count - 1)]
}
function WaitTrace([int]$from, [string]$pattern, [int]$ms) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $d = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $d) {
    $l = @(UiaTraceSince $from | Where-Object { $_ -match $pattern })
    if ($l.Count -gt 0) { return $sw.ElapsedMilliseconds }
    Start-Sleep -Milliseconds 120
  }
  return -1
}
function RestartPencraft([bool]$withGate) {
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 1800
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log', 'trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p ($p + '.pre-gate') -Force }
  }
  if ($withGate) { $env:PENCRAFT_UIA_TEST_FOCUS_GATE = $GATE } else { Remove-Item Env:PENCRAFT_UIA_TEST_FOCUS_GATE -ErrorAction SilentlyContinue }
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
}
try {
  Say ("GATE artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("GATE begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'GATE result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  New-Item -ItemType Directory -Force -Path 'C:\PencraftTest\gate' | Out-Null
  Remove-Item ($GATE + '*') -ErrorAction SilentlyContinue
  RestartPencraft $true
  Say ("GATE procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " uiaProcs=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)

  # ---------------- Held worker is abandoned; text stays unchanged ----------------
  [IO.File]::WriteAllText($GATE, 'hold')
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $aOk = $false; $aDetail = "setup=$s card=$open"
  if ($s -and $open) {
    $cardH = [WG32]::ByTitle('Pencraft suggestion')
    [WG32]::FocusNow($cardH); Start-Sleep -Milliseconds 150
    $mark = UiaTraceCount
    $sw = [Diagnostics.Stopwatch]::StartNew()
    [void](ClickCard 'Accept')
    $enteredMs = -1
    $d = (Get-Date).AddMilliseconds(6000)
    while ((Get-Date) -lt $d) { if (Test-Path ($GATE + '.entered')) { $enteredMs = $sw.ElapsedMilliseconds; break }; Start-Sleep -Milliseconds 50 }
    $abandonedMs = WaitTrace $mark 'focus worker abandoned kind=foreground' 9000
    $failMs = WaitTrace $mark 'focus_field .*result=False' 3000
    Start-Sleep -Milliseconds 600
    $textDuring = ReadEdA
    $during = UiaTraceSince $mark
    $hasWriteDuring = @($during | Where-Object { $_ -match 'native_edit replace sent=True|replace_span done .*ok=True|typed replace' }).Count
    $hasEnteredTrace = @($during | Where-Object { $_ -match 'focus gate entered kind=foreground' }).Count
    $hasBusy = @($during | Where-Object { $_ -match 'focus worker busy' }).Count
    $okDuring = ($enteredMs -ge 0) -and ($abandonedMs -ge 0) -and ($failMs -ge 0) -and ($textDuring -eq $BASE) -and ($hasWriteDuring -eq 0) -and ($hasEnteredTrace -ge 1)
    $aOk = $okDuring
    $aDetail = "enteredMs=$enteredMs abandonedMs=$abandonedMs focusFailMs=$failMs textDuring=[$textDuring] writesDuring=$hasWriteDuring gateEnteredTrace=$hasEnteredTrace busyTrace=$hasBusy"
    # Release the held worker; the cancelled worker must skip its focus call and free the slot.
    [IO.File]::WriteAllText(($GATE + '.release'), 'go')
    $cancelledMs = WaitTrace $mark 'focus worker cancelled-after-gate kind=foreground' 6000
    Start-Sleep -Milliseconds 900
    $after = UiaTraceSince $mark
    $hasReleaseTrace = @($after | Where-Object { $_ -match 'focus gate released kind=foreground cancelled=True' }).Count
    $hasRestoreOkAfter = @($after | Where-Object { $_ -match 'restore ok ' }).Count
    $hasLateWrite = @($after | Where-Object { $_ -match 'native_edit replace sent=True|replace_span done .*ok=True' }).Count
    $textAfterRelease = ReadEdA
    $aOk = $aOk -and ($cancelledMs -ge 0) -and ($hasReleaseTrace -ge 1) -and ($hasRestoreOkAfter -eq 0) -and ($hasLateWrite -eq 0) -and ($textAfterRelease -eq $BASE)
    $aDetail += " cancelledAfterGateMs=$cancelledMs releaseTrace=$hasReleaseTrace restoreOkAfterAbandon=$hasRestoreOkAfter lateWrites=$hasLateWrite textAfterRelease=[$textAfterRelease]"
  }
  Record 'G1-abandoned-worker-cancelled-no-late-focus-or-text' $aOk $aDetail
  Remove-Item ($GATE + '*') -ErrorAction SilentlyContinue

  # ---------------- Recovery after the abandoned worker released the slot ----------------
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1500)
  $s = SetEdA $BASE
  $open = HoverFresh 88 137 4200
  $rOk = $false; $rDetail = "setup=$s card=$open"
  if ($s -and $open) {
    [void](ClickCard 'Accept')
    $exact = WaitEdA $ACC 9000
    $closed = WaitClosed 900
    Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A)
    $undoOk = WaitEdA $BASE 4000
    $u = @(Get-Content (UiaTracePath) -ErrorAction SilentlyContinue | Where-Object { $_ -match 'replace_span .*native_edit fast-readback' }).Count
    $rOk = $exact -and $closed -and $undoOk
    $rDetail = "exact=$exact closed=$closed undo=$undoOk fastReadbackTrace=$u text=[$(ReadEdA)]"
  }
  Record 'G2-recovery-after-release' $rOk $rDetail
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  RestartPencraft $false
  Say ("GATE SUMMARY pass=$($script:pass) fail=$($script:fail)")
} catch { Say ("GATE ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
Remove-Item ($GATE + '*') -ErrorAction SilentlyContinue
Remove-Item Env:PENCRAFT_UIA_TEST_FOCUS_GATE -ErrorAction SilentlyContinue
State 'DONE'
Stop-Transcript
