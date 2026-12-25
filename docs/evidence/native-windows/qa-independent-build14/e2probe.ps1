$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogFile = 'C:\PencraftTest\logs\qa_runner.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\runner-qa.log -Append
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
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$ACC_B = 'The quick brown fox jump over the lazy dog.'
$FIX2 = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$script:pass = 0; $script:fail = 0
function CardRect { return [QW32]::RectOf('Pencraft suggestion') }
function CardOpen { $r = CardRect; return ($r -ne '') }
function ReadEd([string]$name) { return (Get-EditorText $name).Trim() }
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
  for ($t=0; $t -lt 6; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 250 }
  Start-Sleep -Milliseconds 150
  $r = Get-EditorRect $name
  [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 300
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E); Start-Sleep -Milliseconds 250
  if ($text.Length -gt 43) { [Ui]::TypeText($text.Substring(0, 43)); Start-Sleep -Milliseconds 2400; [Ui]::TypeText($text.Substring(43)) } else { [Ui]::TypeText($text) }
  Start-Sleep -Milliseconds 4200
  $deadline = (Get-Date).AddMilliseconds(4000)
  while ((Get-Date) -lt $deadline) { if ((ReadEd $name) -eq $text) { return $true }; Start-Sleep -Milliseconds 200 }
  return $false
}
function HoverAt([int]$x, [int]$y, [int]$ms) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 180
  [Ui]::MoveAbs($x, $y)
  return (WaitCard $ms)
}
function HoverScanSecond {
  for ($pass = 1; $pass -le 3; $pass++) {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 200
    for ($x = 552; $x -le 596; $x += 4) {
      [Ui]::MoveAbs($x, 137)
      if (WaitCard 1200) { return $true }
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
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  if ($null -eq $w) { Say 'E2P result=FAIL fixture'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $sA = SetEd 'Editor A' $BASE; $sB = SetEd 'Editor B' $BASE_B
  Say ("E2P setup A=$sA B=$sB")
  $ra = Get-EditorRect 'Editor A'; $rb = Get-EditorRect 'Editor B'
  Say ("E2P rects A=$($ra -join ',') B=$($rb -join ',')")
  [Ui]::MoveAbs(500,500); Start-Sleep -Milliseconds 250
  [Ui]::Click([int]($ra[0] + 250), [int]($ra[1] + 22)); Start-Sleep -Milliseconds 500
  $u = Find-NamedWindow 'Pencraft underlines' 0
  $ur = ''; if ($null -ne $u) { try { $r = $u.Current.BoundingRectangle; $ur = "$([int]$r.X),$([int]$r.Y),$([int]$r.Width)x$([int]$r.Height)" } catch {} }
  Say ("E2P afterClickA underline=[$ur] at88=$([QW32]::AtPoint(88,137)) card=$([QW32]::RectOf('Pencraft suggestion')) textA=[$((Get-EditorText 'Editor A').Trim())]")
  $h1 = HoverAt 88 137 2200
  Say ("E2P hover1=$h1 card=$([QW32]::RectOf('Pencraft suggestion')) at88=$([QW32]::AtPoint(88,137))")
  if (-not $h1) {
    [Ui]::MoveAbs(500,500); Start-Sleep -Milliseconds 200
    [Ui]::MoveAbs(90,137); $h2 = WaitCard 2200
    Say ("E2P hover2=$h2 card=$([QW32]::RectOf('Pencraft suggestion'))")
    if (-not $h2) {
      [Ui]::Click([int]($ra[0] + 250), [int]($ra[1] + 22)); Start-Sleep -Milliseconds 1200
      [Ui]::MoveAbs(500,500); Start-Sleep -Milliseconds 200
      [Ui]::MoveAbs(88,137); $h3 = WaitCard 2200
      Say ("E2P hover3=$h3 card=$([QW32]::RectOf('Pencraft suggestion'))")
    }
  }
  Say 'E2P result=DONE'
} catch { Say ('E2P ERROR ' + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
