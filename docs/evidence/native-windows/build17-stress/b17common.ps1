$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class B17W32 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int n);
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
$BASE_A = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC_A = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX_A = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$FIX2_A = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$ACC_B = 'The quick brown fox jump over the lazy dog.'
$FIX_B = 'The quick brown fox jumps over the lazy dog.'
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $script:LogFile -Value ((Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') + ' ' + $l) -Encoding UTF8 }
function CardRect { return [B17W32]::RectOf('Pencraft suggestion') }
function CardOpen { return ((CardRect) -ne '') }
function ReadEd([string]$name) {
  if ($name -eq 'Editor A') { return [B17W32]::ControlTextAt(88, 137).Trim() }
  if ($name -eq 'Editor B') { return [B17W32]::ControlTextAt(88, 373).Trim() }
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
  return (WaitCard $ms)
}
function HoverEditor([string]$name, [int]$ms = 1600) {
  $r = Get-EditorRect $name
  $ok = HoverAt ([int]($r[0] + 20)) ([int]($r[1] + 22)) $ms
  if (-not $ok) { $ok = HoverAt ([int]($r[0] + 22)) ([int]($r[1] + 24)) $ms }
  return $ok
}
function HoverSecondA {
  for ($pass = 1; $pass -le 3; $pass++) {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
    [void](WaitClosed 1200)
    for ($x = 500; $x -le 660; $x += 4) {
      [Ui]::MoveAbs($x, 137)
      if (WaitCard 300) { return $true }
    }
  }
  return $false
}
function ClickCardAction([string]$action) {
  $r = CardRect; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function InvokeCard([string]$prefix, [bool]$moveToButton) {
  $h = [B17W32]::ByTitle('Pencraft suggestion')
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
function UndoEd([string]$name, [string]$expect, [int]$ms = 1800) {
  [Ui]::Combo(0x11, 0x5A)
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) {
    if ((ReadEd $name) -eq $expect) { Start-Sleep -Milliseconds 180; return ((ReadEd $name) -eq $expect) }
    Start-Sleep -Milliseconds 140
  }
  return $false
}
function CardButtonNames {
  $h = [B17W32]::ByTitle('Pencraft suggestion')
  if ($h -eq [IntPtr]::Zero) { return 'no-card' }
  try {
    $card = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
    $names = @()
    foreach ($b in $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) { try { $names += $b.Current.Name } catch {} }
    return ($names -join ',')
  } catch { return 'button-query-error' }
}
