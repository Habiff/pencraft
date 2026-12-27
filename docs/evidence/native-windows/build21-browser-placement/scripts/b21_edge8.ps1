$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b21\edge8-b21.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-edge8-b21.log -Append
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
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$ACC_B = 'The quick brown fox jump over the lazy dog.'
$FIX2 = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$script:pass = 0; $script:fail = 0
function CardRect { return [QW32]::RectOf('Pencraft suggestion') }
function CardOpen { $r = CardRect; return ($r -ne '') }
function ReadEd([string]$name) {
  if ($name -eq 'Editor A') { return [QW32]::ControlTextAt(88, 137).Trim() }
  if ($name -eq 'Editor B') { return [QW32]::ControlTextAt(88, 373).Trim() }
  return (Get-EditorText $name).Trim()
}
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
function WaitEd([string]$name, [string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { $t = ReadEd $name; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 140 }
  return (ReadEd $name)
}
function SetEd([string]$name, [string]$text) {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
    Start-Sleep -Milliseconds 150
    $r = Get-EditorRect $name
    [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 300
    [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 300
    if ($text.Length -gt 0) { Set-Clipboard -Value $text; Start-Sleep -Milliseconds 120; [Ui]::Combo(0x11, 0x56) }
    Start-Sleep -Milliseconds 4200
    $deadline = (Get-Date).AddMilliseconds(6000)
    while ((Get-Date) -lt $deadline) { if ((ReadEd $name) -eq $text) { return $true }; Start-Sleep -Milliseconds 200 }
  }
  return $false
}
function HoverAt([int]$x, [int]$y, [int]$ms) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
  [void](WaitClosed 1200)
  [Ui]::MoveAbs($x, $y)
  return (WaitCard 4200)
}
function HoverScanSecond {
  for ($pass = 1; $pass -le 3; $pass++) {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
    [void](WaitClosed 1200)
    for ($x = 552; $x -le 596; $x += 4) {
      [Ui]::MoveAbs($x, 137)
      if (WaitCard 1800) { return $true }
    }
  }
  return $false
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
function UndoCombo { [Ui]::Combo(0x11, 0x5A) }
try {
  Say ("QA-EXTRA artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("QA-EXTRA begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  if ($null -eq $w) { Say 'QA-EXTRA result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $script:pass = 0; $script:fail = 0
  function Record([string]$label, [bool]$ok, [string]$detail) {
    if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
    Say ("CHECK name=$label result=" + $(if($ok){'PASS'}else{'FAIL'}) + " " + $detail)
  }
  # E1 stale typing while a card is open
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E1-stale-typing' $false 'detail=setup-failed' } else {
    if (-not (HoverAt 88 137 2200)) { Record 'E1-stale-typing' $false 'detail=card-not-open' } else {
      [Ui]::Combo(0x11, 0x24); Start-Sleep -Milliseconds 180; [Ui]::TypeText('X '); Start-Sleep -Milliseconds 1600
      $closed = WaitClosed 4000; $t = ReadEd 'Editor A'
      Record 'E1-stale-typing' ($closed -and ($t -eq ('X ' + $BASE))) ("closed=$closed exact=$($t -eq ('X ' + $BASE)) text=[$t]")
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E2 field switch A to B
  $sA = SetEd 'Editor A' $BASE; $sB = SetEd 'Editor B' $BASE_B
  if (-not ($sA -and $sB)) { Record 'E2-field-switch' $false "detail=setup-failed A=$sA B=$sB" } else {
    $ra2 = Get-EditorRect 'Editor A'
    [Ui]::Click([int]($ra2[0] + 250), [int]($ra2[1] + 22)); Start-Sleep -Milliseconds 500
    if (-not (HoverAt 88 137 2200)) { Record 'E2-field-switch' $false 'detail=cardA-not-open' } else {
      $rb = Get-EditorRect 'Editor B'
      [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 800
      $closedA = WaitClosed 4000
      $a1 = ReadEd 'Editor A'
      [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 180
      [Ui]::MoveAbs([int]($rb[0] + 20), [int]($rb[1] + 22)); $openB = WaitCard 4200
      if (-not $openB) { Record 'E2-field-switch' $false "detail=cardB-not-open closedA=$closedA" } else {
        [void](ClickCard 'Accept')
        $b1 = WaitEd 'Editor B' $ACC_B 9000; $closedB = WaitClosed 4000
        $a2 = ReadEd 'Editor A'
        Start-Sleep -Milliseconds 540; UndoCombo
        $uB = (WaitEd 'Editor B' $BASE_B 4000) -eq $BASE_B
        $ok = $closedA -and ($a1 -eq $BASE) -and ($b1 -eq $ACC_B) -and $closedB -and ($a2 -eq $BASE) -and $uB
        Record 'E2-field-switch' $ok ("closedA=$closedA Aunchanged1=$($a1 -eq $BASE) Bexact=$($b1 -eq $ACC_B) closedB=$closedB Aunchanged2=$($a2 -eq $BASE) undoB=$uB Btext=[$(ReadEd 'Editor B')]")
      }
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E3 protected password field
  for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
  $rp = Get-EditorRect 'Password'
  [Ui]::Click([int]($rp[0] + 250), [int]($rp[1] + 22)); Start-Sleep -Milliseconds 350
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 200
  [Ui]::TypeText('Teh quik brown fox'); Start-Sleep -Milliseconds 3800
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  $uRect = [QW32]::RectOf('Pencraft underlines'); $underPw = $false
  if ($uRect -ne '') {
    $up = $uRect.Split(','); $uq = $up[2].Split('x')
    $ux = [int]$up[0]; $uy = [int]$up[1]; $uw = [int]$uq[0]; $uh = [int]$uq[1]
    if (($ux -lt ($rp[0] + $rp[2])) -and (($ux + $uw) -gt $rp[0]) -and ($uy -lt ($rp[1] + $rp[3])) -and (($uy + $uh) -gt $rp[1])) { $underPw = $true }
  }
  [Ui]::MoveAbs([int]($rp[0] + 20), [int]($rp[1] + 22)); Start-Sleep -Milliseconds 1300
  $cardPw = CardOpen
  Record 'E3-protected-password' ((-not $underPw) -and (-not $cardPw)) ("underlineOverPw=$underPw card=$cardPw underline=[$uRect]")
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E4 repeated corrections: mouse Fix sentence then mouse Accept on the next issue
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E4-repeated-mouse' $false 'detail=setup-failed' } else {
    if (-not (HoverAt 88 137 2200)) { Record 'E4-repeated-mouse' $false 'detail=card1-not-open' } else {
      [void](ClickCard 'Fix'); $t1 = WaitEd 'Editor A' $FIX 9000; $cl1 = WaitClosed 4000
      Start-Sleep -Milliseconds 650
      $open2 = HoverScanSecond
      if (-not $open2) { Record 'E4-repeated-mouse' $false ("detail=card2-not-open fixed1=$($t1 -eq $FIX) closed1=$cl1") } else {
        [void](ClickCard 'Accept'); $t2 = WaitEd 'Editor A' $FIX2 9000; $cl2 = WaitClosed 4000
        Start-Sleep -Milliseconds 540; UndoCombo; $u1 = WaitEd 'Editor A' $FIX 4000
        Start-Sleep -Milliseconds 260; UndoCombo; $u2 = WaitEd 'Editor A' $BASE 4000
        $ok = ($t1 -eq $FIX) -and $cl1 -and ($t2 -eq $FIX2) -and $cl2 -and ($u1 -eq $FIX) -and ($u2 -eq $BASE)
        Record 'E4-repeated-mouse' $ok ("fix1=$($t1 -eq $FIX) closed1=$cl1 fix2=$($t2 -eq $FIX2) closed2=$cl2 undo1=$($u1 -eq $FIX) undo2=$($u2 -eq $BASE) text=[$(ReadEd 'Editor A')]")
      }
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E5 repeated corrections with UIA InvokePattern twice
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E5-repeated-uia' $false 'detail=setup-failed' } else {
    if (-not (HoverAt 88 137 2200)) { Record 'E5-repeated-uia' $false 'detail=card1-not-open' } else {
      $inv1 = InvokeCard 'Fix sentence' $true
      $t1 = WaitEd 'Editor A' $FIX 9000; $cl1 = WaitClosed 4000
      Start-Sleep -Milliseconds 650
      $open2 = HoverScanSecond
      if (-not $open2) { Record 'E5-repeated-uia' $false ("detail=card2-not-open invoked1=$inv1 fixed1=$($t1 -eq $FIX) closed1=$cl1") } else {
        $inv2 = InvokeCard 'Accept' $false
        $t2 = WaitEd 'Editor A' $FIX2 9000; $cl2 = WaitClosed 4000
        Start-Sleep -Milliseconds 540; UndoCombo; $u1 = WaitEd 'Editor A' $FIX 4000
        Start-Sleep -Milliseconds 260; UndoCombo; $u2 = WaitEd 'Editor A' $BASE 4000
        $ok = ($inv1 -like 'Fix sentence*') -and ($t1 -eq $FIX) -and $cl1 -and ($inv2 -like 'Accept*') -and ($t2 -eq $FIX2) -and $cl2 -and ($u1 -eq $FIX) -and ($u2 -eq $BASE)
        Record 'E5-repeated-uia' $ok ("inv1=[$inv1] fix1=$($t1 -eq $FIX) closed1=$cl1 inv2=[$inv2] fix2=$($t2 -eq $FIX2) closed2=$cl2 undo1=$($u1 -eq $FIX) undo2=$($u2 -eq $BASE) text=[$(ReadEd 'Editor A')]")
      }
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E6 fast click as soon as the card opens
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E6-fast' $false 'detail=setup-failed' } else {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200); [Ui]::MoveAbs(88, 137)
    if (-not (WaitCard 4200)) { Record 'E6-fast' $false 'detail=card-not-open' } else {
      [void](ClickCard 'Accept'); $t = WaitEd 'Editor A' $ACC 9000; $cl = WaitClosed 4000
      Start-Sleep -Milliseconds 540; UndoCombo; $u = (WaitEd 'Editor A' $BASE 4000) -eq $BASE
      Record 'E6-fast' (($t -eq $ACC) -and $cl -and $u) ("exact=$($t -eq $ACC) closed=$cl undo=$u text=[$t]")
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E7 delayed interaction: wait 2s before clicking a visible card
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E7-delayed' $false 'detail=setup-failed' } else {
    if (-not (HoverAt 88 137 2200)) { Record 'E7-delayed' $false 'detail=card-not-open' } else {
      Start-Sleep -Milliseconds 2000
      if (-not (CardOpen)) { Record 'E7-delayed' $false 'detail=card-expired-before-click' } else {
        [void](ClickCard 'Fix'); $t = WaitEd 'Editor A' $FIX 9000; $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; UndoCombo; $u = (WaitEd 'Editor A' $BASE 4000) -eq $BASE
        Record 'E7-delayed' (($t -eq $FIX) -and $cl -and $u) ("exact=$($t -eq $FIX) closed=$cl undo=$u text=[$t]")
      }
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  # E8 delayed stale typing
  $s = SetEd 'Editor A' $BASE
  if (-not $s) { Record 'E8-delayed-stale' $false 'detail=setup-failed' } else {
    if (-not (HoverAt 88 137 2200)) { Record 'E8-delayed-stale' $false 'detail=card-not-open' } else {
      Start-Sleep -Milliseconds 1500
      [Ui]::Combo(0x11, 0x24); Start-Sleep -Milliseconds 180; [Ui]::TypeText('X '); Start-Sleep -Milliseconds 1600
      $cl = WaitClosed 4000; $t = ReadEd 'Editor A'
      Record 'E8-delayed-stale' ($cl -and ($t -eq ('X ' + $BASE))) ("closed=$cl exact=$($t -eq ('X ' + $BASE)) text=[$t]")
    }
  }
  Say ("QA-EXTRA SUMMARY checks_passed=$($script:pass) checks_failed=$($script:fail)")
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
