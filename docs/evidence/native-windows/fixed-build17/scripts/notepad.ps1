$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$Log = 'C:\PencraftTest\logs\notepad.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\runner-np.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W32 {
  [StructLayout(LayoutKind.Sequential)] public struct WRECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out WRECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static IntPtr HwndByTitle(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.ToString() == title) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string RectOf(string title) {
    var h = HwndByTitle(title);
    if (h == IntPtr.Zero || !IsWindowVisible(h)) return "";
    WRECT r; GetWindowRect(h, out r);
    if ((r.R - r.L) <= 0) return "";
    return r.L + "," + r.T + "," + (r.R - r.L) + "x" + (r.B - r.T);
  }
  public static string AtPoint(int x, int y) {
    POINT p; p.X = x; p.Y = y;
    IntPtr h = WindowFromPoint(p);
    return h.ToInt64().ToString();
  }
}
"@
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$FIX2 = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0
function CardOpen { return ([W32]::RectOf('Pencraft suggestion') -ne '') }
function CardEl { $h = [W32]::HwndByTitle('Pencraft suggestion'); if ($h -eq [IntPtr]::Zero) { return $null }; try { return [System.Windows.Automation.AutomationElement]::FromHandle($h) } catch { return $null } }
function CardText {
  $c = CardEl; if ($null -eq $c) { return '' }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
  $out = ''
  try { foreach ($t in $c.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) { try { $out += $t.Current.Name + ' | ' } catch {} } } catch {}
  return $out
}
function ReadDoc {
  try { $e = [System.Windows.Automation.AutomationElement]::FromHandle($script:dh); $tp = $e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); return ($tp.DocumentRange.GetText(-1)).Trim() } catch { return '<read failed>' }
}
function WordRect([string]$word) {
  try {
    $e = [System.Windows.Automation.AutomationElement]::FromHandle($script:dh)
    $tp = $e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
    $r = $tp.DocumentRange.FindText($word, $false)
    if ($null -eq $r) { return $null }
    $b = $r.GetBoundingRectangles()
    if ($null -ne $b -and $b.Length -ge 4) { return @([double]$b[0], [double]$b[1], [double]$b[2], [double]$b[3]) }
  } catch {}
  return $null
}
function WaitText([string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) {
    $t = ReadDoc
    if ($t -eq $expect) { return $t }
    Start-Sleep -Milliseconds 200
  }
  return (ReadDoc)
}
function WaitCard([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 90 }
  return $false
}
function WaitClosed([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 120 }
  return $false
}
function ScanOpen([int]$x, [int]$y) {
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 260
  return (CardOpen)
}
function HoverWord([string]$word) {
  $wr = WordRect $word
  if ($null -ne $wr) {
    $x = [int]($wr[0] + ($wr[2] / 2)); $y = [int]($wr[1] + ($wr[3] / 2))
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 220
    [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 1000
    $ok = WaitCard 1200
    if ($ok) { Say ("HOVER via-rect word=$word point=$x,$y wordRect=$($wr -join ',') card=$([W32]::RectOf('Pencraft suggestion')) underline=$([W32]::RectOf('Pencraft underlines'))"); return $true }
  }
  $dx = $script:docRect[0]; $dy = $script:docRect[1]
  $kind = if ($word -ceq 'Teh') { 'first' } else { 'second' }
  $pts = New-Object System.Collections.ArrayList
  if ($kind -eq 'first') {
    if ($null -ne $script:firstHover) {
      for ($oy = -8; $oy -le 8; $oy += 4) { for ($ox = -12; $ox -le 12; $ox += 3) { [void]$pts.Add(@(($script:firstHover[0] + $ox), ($script:firstHover[1] + $oy))) } }
    } else {
      $ys = @(18, 14, 22, 10, 26, 30, 6)
      $xs = @(16, 20, 12, 24, 28, 32, 36, 40, 44, 48, 52, 8, 4)
      foreach ($oy in $ys) { foreach ($ox in $xs) { [void]$pts.Add(@(($dx + $ox), ($dy + $oy))) } }
    }
  } else {
    $baseY = if ($null -ne $script:firstHover) { $script:firstHover[1] } else { $dy + 18 }
    $ys = @($baseY, ($baseY - 3), ($baseY + 3), ($baseY - 6), ($baseY + 6))
    for ($px = 450; $px -le 640; $px += 3) { foreach ($yy in $ys) { [void]$pts.Add(@($px, $yy)) } }
  }
  foreach ($pt in $pts) {
    $x = [int]$pt[0]; $y = [int]$pt[1]
    if (ScanOpen $x $y) {
      if ($kind -eq 'first' -and $null -eq $script:firstHover) { $script:firstHover = @($x, $y) }
      Say ("HOVER via-scan word=$word point=$x,$y card=$([W32]::RectOf('Pencraft suggestion')) underline=$([W32]::RectOf('Pencraft underlines')) at=$([W32]::AtPoint($x,$y)) text=$((ReadDoc))")
      return $true
    }
  }
  $script:hoverMiss += 1
  Say ("HOVER-MISS word=$word rect=$([W32]::RectOf('Pencraft suggestion')) underline=$([W32]::RectOf('Pencraft underlines')) text=$((ReadDoc))")
  return $false
}
function InvokeBtn([string]$prefix) {
  $card = CardEl; if ($null -eq $card) { return 'no-card' }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  for ($try=0; $try -lt 12; $try++) {
    try {
      foreach ($b in $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
        try { $nm = $b.Current.Name; if ($nm -like ($prefix + '*')) { $p = $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern); $p.Invoke(); return $nm } } catch {}
      }
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  return 'button-not-found'
}
function ClickBtn([int]$ox, [int]$oy) {
  $r = [W32]::RectOf('Pencraft suggestion')
  if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + $oy
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 420
  [Ui]::Click($x, $y)
  return $true
}
function Undo([string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  $t = ''
  while ((Get-Date) -lt $deadline) {
    $t = ReadDoc
    if ($t -eq $expect) { return $true }
    Start-Sleep -Milliseconds 150
  }
  return $false
}
function FgInfo {
  $h = [W32]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 256
  [void][Ui]::GetWindowText($h, $sb, 256)
  return ($h.ToInt64().ToString() + '|' + $sb.ToString())
}
try {
  Say 'NOTEPAD begin'
  Get-Process notepad,powershell_ise -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 900
  Start-Process notepad.exe
  Start-Sleep -Seconds 1
  $np = $null
  for ($i=0; $i -lt 40; $i++) { $np = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1; if ($null -ne $np) { break }; Start-Sleep -Milliseconds 500 }
  if ($null -eq $np) { Say 'NOTEPAD result=FAIL detail=process-not-started'; State 'DONE'; Stop-Transcript; exit }
  $nh = $np.MainWindowHandle
  [Ui]::ShowWindow($nh, 9) | Out-Null
  [Ui]::SetForegroundWindow($nh) | Out-Null
  Start-Sleep -Milliseconds 1200
  $winEl = [System.Windows.Automation.AutomationElement]::FromHandle($nh)
  $docCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
  $docEl = $winEl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $docCond)
  if ($null -eq $docEl) { Say 'NOTEPAD result=FAIL detail=document-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:dh = [IntPtr]$docEl.Current.NativeWindowHandle
  $dr = $docEl.Current.BoundingRectangle
  $script:docRect = @([int]$dr.X, [int]$dr.Y, [int]$dr.Width, [int]$dr.Height)
  Say ("NOTEPAD win=$($nh.ToInt64()) title=[$($winEl.Current.Name)] docHwnd=$($script:dh.ToInt64()) docRect=$([int]$dr.X),$([int]$dr.Y),$([int]$dr.Width)x$([int]$dr.Height) dpi=$([W32]::GetDpiForWindow($nh)) class=[$($docEl.Current.ClassName)] patterns=$((($docEl.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers.Pattern','' }) -join ','))")
  [Ui]::Click([int]($dr.X + 60), [int]($dr.Y + 28)); Start-Sleep -Milliseconds 400
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 180; [Ui]::Combo(0x2E, 0x2E)
  Start-Sleep -Milliseconds 300
  try { [System.Windows.Forms.Clipboard]::SetText($BASE); [Ui]::Combo(0x11, 0x56); Say 'SETUP pasted' } catch { Say ("SETUP paste-error " + $_.Exception.Message) }
  Start-Sleep -Milliseconds 1500
  $t0 = WaitText $BASE 9000
  Say ("SETUP text-exact=" + ($t0 -eq $BASE) + " actual=[$t0]")
  if ($t0 -ne $BASE) { Say 'NOTEPAD result=FAIL detail=could-not-set-text'; State 'DONE'; Stop-Transcript; exit }
  $uEnd = (Get-Date).AddSeconds(10); $uSeen = $false
  while ((Get-Date) -lt $uEnd) { if ([W32]::RectOf('Pencraft underlines') -ne '') { $uSeen = $true; break }; Start-Sleep -Milliseconds 200 }
  Say ("UNDERLINE seen=$uSeen rect=$([W32]::RectOf('Pencraft underlines'))")
  $wr = WordRect 'Teh'
  if ($null -ne $wr) { Say ("WORD Teh rect=$($wr -join ',') center=$([int]($wr[0]+$wr[2]/2)),$([int]($wr[1]+$wr[3]/2))") } else { Say 'WORD Teh rect=missing' }
  # N1 mouse Accept
  if (HoverWord 'Teh') {
    $r = [W32]::RectOf('Pencraft suggestion').Split(','); $q = $r[2].Split('x')
    Say ("N1 card=$([W32]::RectOf('Pencraft suggestion')) atAccept=$([W32]::AtPoint(([int]$r[0]+58),([int]$r[1]+168)))")
    [void](ClickBtn 58 168)
    $t = WaitText $ACC 7000; $cl = WaitClosed 3000
    $ok = ($t -eq $ACC) -and $cl
    Say ("N1 mouse-accept result=" + $(if($ok){'PASS'}else{'FAIL'}) + " exact=$($t -eq $ACC) closed=$cl text=[$t]")
    Start-Sleep -Milliseconds 550
    Say ("N1 undo fg=$(FgInfo)")
    [Ui]::Combo(0x11, 0x5A)
    $u = Undo $BASE 2500
    Say ("N1 undo result=" + $(if($u){'PASS'}else{'FAIL'}) + " fg=$(FgInfo) text=[$(ReadDoc)]")
    if ($ok -and $u) { $script:pass += 2 } else { $script:fail += 1 }
  } else { Say 'N1 mouse-accept result=FAIL detail=card-not-open'; $script:fail += 1 }
  # N2 mouse Fix sentence
  if (HoverWord 'Teh') {
    [void](ClickBtn 173 168)
    $t = WaitText $FIX 7000; $cl = WaitClosed 3000
    $ok = ($t -eq $FIX) -and $cl
    Say ("N2 mouse-fix-sentence result=" + $(if($ok){'PASS'}else{'FAIL'}) + " exact=$($t -eq $FIX) closed=$cl text=[$t] card=[$(CardText)]")
    Start-Sleep -Milliseconds 550
    Say ("N2 undo fg=$(FgInfo)")
    [Ui]::Combo(0x11, 0x5A)
    $u = Undo $BASE 2500
    Say ("N2 undo result=" + $(if($u){'PASS'}else{'FAIL'}) + " fg=$(FgInfo) text=[$(ReadDoc)]")
    if ($ok -and $u) { $script:pass += 2 } else { $script:fail += 1 }
  } else { Say 'N2 mouse-fix-sentence result=FAIL detail=card-not-open'; $script:fail += 1 }
  # N3 UIA Fix sentence
  if (HoverWord 'Teh') {
    $inv = InvokeBtn 'Fix sentence'
    $t = WaitText $FIX 7000; $cl = WaitClosed 3000
    $ok = ($inv -like 'Fix sentence*') -and ($t -eq $FIX) -and $cl
    Say ("N3 uia-fix-sentence result=" + $(if($ok){'PASS'}else{'FAIL'}) + " invoked=[$inv] exact=$($t -eq $FIX) closed=$cl card=[$(CardText)] text=[$t]")
    Start-Sleep -Milliseconds 550
    Say ("N3 undo fg=$(FgInfo)")
    [Ui]::Combo(0x11, 0x5A)
    $u = Undo $BASE 2500
    Say ("N3 undo result=" + $(if($u){'PASS'}else{'FAIL'}) + " fg=$(FgInfo) text=[$(ReadDoc)]")
    if ($ok -and $u) { $script:pass += 2 } else { $script:fail += 1 }
  } else { Say 'N3 uia-fix-sentence result=FAIL detail=card-not-open'; $script:fail += 1 }
  # N4 repeated corrections in same unchanged field, second issue appears without retyping
  if (HoverWord 'Teh') {
    $inv = InvokeBtn 'Fix sentence'
    $t1 = WaitText $FIX 7000; $cl1 = WaitClosed 3000
    if ($t1 -ne $FIX) { Say ("N4 result=FAIL detail=first-fix invoked=[$inv] closed=$cl1 text=[$t1]"); $script:fail += 1; Set-Content C:\PencraftTest\np-n4.txt ($t1) } else {
      Start-Sleep -Milliseconds 600
      $uSeen2 = $false; $uEnd2 = (Get-Date).AddSeconds(8)
      while ((Get-Date) -lt $uEnd2) { if ([W32]::RectOf('Pencraft underlines') -ne '') { $uSeen2 = $true; break }; Start-Sleep -Milliseconds 200 }
      Say ("N4 after-first underline=$([W32]::RectOf('Pencraft underlines')) wordTehLow=$(if ($null -ne (WordRect 'teh')) { (WordRect 'teh') -join ',' } else { 'missing' })")
      if (HoverWord 'teh') {
        Say ("N4 card2=[$(CardText)] rect=$([W32]::RectOf('Pencraft suggestion'))")
        $inv2 = InvokeBtn 'Accept'
        $t2 = WaitText $FIX2 7000; $cl2 = WaitClosed 3000
        $ok2 = ($inv2 -like 'Accept*') -and ($t2 -eq $FIX2) -and $cl2
        Say ("N4 second-correction result=" + $(if($ok2){'PASS'}else{'FAIL'}) + " invoked=[$inv2] exact=$($t2 -eq $FIX2) closed=$cl2 text=[$t2]")
        Start-Sleep -Milliseconds 550
        Say ("N4 undo1 fg=$(FgInfo)")
        [Ui]::Combo(0x11, 0x5A); $u1 = Undo $FIX 3000
        Start-Sleep -Milliseconds 280
        Say ("N4 undo2 fg=$(FgInfo)")
        [Ui]::Combo(0x11, 0x5A); $u2 = Undo $BASE 3000
        Say ("N4 undo result=" + $(if($u1 -and $u2){'PASS'}else{'FAIL'}) + " undo1=$u1 undo2=$u2 text=[$(ReadDoc)]")
        if ($ok2 -and $u1 -and $u2) { $script:pass += 1 } else { $script:fail += 1 }
      } else { Say 'N4 result=FAIL detail=second-card-not-open'; $script:fail += 1 }
    }
  } else { Say 'N4 result=FAIL detail=first-card-not-open'; $script:fail += 1 }
  Say ("NOTEPAD SUMMARY pass=$($script:pass) fail=$($script:fail) hoverMiss=$($script:hoverMiss)")
} catch { Say ("ERROR " + $_.Exception.Message) }
Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
State 'DONE'
Stop-Transcript
