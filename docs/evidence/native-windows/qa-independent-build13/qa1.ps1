$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogFile = 'C:\PencraftTest\logs\qa1.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\runner-qa1.log -Append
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
  public static string AtPoint(int x, int y) {
    POINT p; p.X = x; p.Y = y;
    IntPtr h = WindowFromPoint(p);
    return h.ToInt64().ToString();
  }
}
"@
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
function CardRect { return [QW32]::RectOf('Pencraft suggestion') }
function CardOpen { $r = CardRect; return ($r -ne '') }
function ReadA { return (Get-EditorText 'Editor A').Trim() }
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
function WaitA([string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { $t = ReadA; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 140 }
  return (ReadA)
}
function SetA([string]$text) {
  for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
  Start-Sleep -Milliseconds 150
  $r = Get-EditorRect 'Editor A'
  [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 300
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 250
  if ($text.Length -gt 43) { [Ui]::TypeText($text.Substring(0, 43)); Start-Sleep -Milliseconds 2400; [Ui]::TypeText($text.Substring(43)) } else { [Ui]::TypeText($text) }
  Start-Sleep -Milliseconds 4200
  $deadline = (Get-Date).AddMilliseconds(4000)
  while ((Get-Date) -lt $deadline) { if ((ReadA) -eq $text) { return $true }; Start-Sleep -Milliseconds 200 }
  return $false
}
function HoverAt([int]$x, [int]$y, [int]$ms) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 180
  [Ui]::MoveAbs($x, $y)
  return (WaitCard $ms)
}
function ClickCardBtn([string]$action) {
  $r = CardRect; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function InvokeCard([string]$prefix, [bool]$moveToButton) {
  $h = [QW32]::ByTitle('Pencraft suggestion')
  if ($h -eq [IntPtr]::Zero) { return 'no-card' }
  if ($moveToButton) {
    $r = CardRect
    if ($r -ne '') {
      $p = $r.Split(','); $ox = 58; if ($prefix -eq 'Fix sentence') { $ox = 173 }
      [Ui]::MoveAbs(([int]$p[0] + $ox), ([int]$p[1] + 168)); Start-Sleep -Milliseconds 240
    }
  }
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
function UndoTo([string]$expect) {
  [Ui]::Combo(0x11, 0x5A)
  $deadline = (Get-Date).AddMilliseconds(2800)
  while ((Get-Date) -lt $deadline) {
    if ((ReadA) -eq $expect) { Start-Sleep -Milliseconds 180; return ((ReadA) -eq $expect) }
    Start-Sleep -Milliseconds 140
  }
  return $false
}
try {
  Say ("QA1 begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  if ($null -eq $w) { Say 'QA1 result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $setupOk = SetA $BASE
  Say ("QA1 setup text-exact=$setupOk actual=[" + (ReadA) + "]")
  if (-not $setupOk) { Say 'QA1 result=FAIL detail=setup-failed'; State 'DONE'; Stop-Transcript; exit }
  $nAcceptMouse = 0; $nAcceptUia = 0; $nFixMouse = 0; $nFixUia = 0
  for ($i = 1; $i -le 30; $i++) {
    $mod = $i % 4
    $action = 'Accept'; $activation = 'mouse'
    if ($mod -eq 1) { $action = 'Accept'; $activation = 'mouse' }
    elseif ($mod -eq 2) { $action = 'Fix'; $activation = 'uia' }
    elseif ($mod -eq 3) { $action = 'Accept'; $activation = 'uia' }
    else { $action = 'Fix'; $activation = 'mouse' }
    $prefix = if ($action -eq 'Accept') { 'Accept' } else { 'Fix sentence' }
    $expect = if ($action -eq 'Accept') { $ACC } else { $FIX }
    if (-not (HoverAt 88 137 2200)) {
      $script:hoverMiss += 1; $script:fail += 1
      Say ("QA i=$i action=$action activation=$activation result=FAIL detail=card-not-open underline=$([QW32]::RectOf('Pencraft underlines')) at=$([QW32]::AtPoint(88,137))")
      [void](SetA $BASE); continue
    }
    $inv = 'mouse'
    if ($activation -eq 'mouse') { [void](ClickCardBtn $action) }
    else { $inv = InvokeCard $prefix ($i % 2 -eq 0) }
    $t = WaitA $expect 6500
    $closed = WaitClosed 2500
    $exact = ($t -eq $expect)
    $invOk = $true
    if ($activation -eq 'uia') { $invOk = ($inv -like ($prefix + '*')) }
    $undoOk = $false
    $undoText = ''
    if ($exact) { Start-Sleep -Milliseconds 540; $undoOk = UndoTo $BASE; $undoText = ReadA } else { $undoText = ReadA }
    $ok = $exact -and $closed -and $invOk -and $undoOk
    if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
    if ($ok) {
      if ($action -eq 'Accept' -and $activation -eq 'mouse') { $nAcceptMouse += 1 }
      elseif ($action -eq 'Accept' -and $activation -eq 'uia') { $nAcceptUia += 1 }
      elseif ($action -eq 'Fix' -and $activation -eq 'mouse') { $nFixMouse += 1 }
      else { $nFixUia += 1 }
    }
    Say ("QA i=$i action=$action activation=$activation invoked=[$inv] exact=$exact closed=$closed undo=$undoOk result=" + $(if($ok){'PASS'}else{'FAIL'}) + " text=[$t] undoText=[$undoText]")
    if (-not $ok) {
      Say ("QA-FAIL i=$i card=[$([QW32]::RectOf('Pencraft suggestion'))] underline=[$([QW32]::RectOf('Pencraft underlines'))] at=[$([QW32]::AtPoint(88,137))]")
      [void](SetA $BASE)
    }
    Start-Sleep -Milliseconds 320
  }
  Say ("QA1 SUMMARY actions=30 pass=" + $script:pass + " fail=" + $script:fail + " hoverMiss=" + $script:hoverMiss + " acceptMouse=$nAcceptMouse acceptUia=$nAcceptUia fixMouse=$nFixMouse fixUia=$nFixUia")
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
