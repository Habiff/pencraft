$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b18'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b18\reinstall-attempt2.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b18\runner-reinstall-attempt2.log -Append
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
  Say ("QA-REINSTALL begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $expectSetup = '759FA671AD9795776F1E8A397D984B6BC20DD8325EA0B53C772B08763EEF3946'
  $expectUia = '0268BE8D43927B78BFC0A4D45D353A7627D24A1FDDD5DC986EB71E47CB334529'
  $expectAsar = 'E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D'
  $setup = 'C:\PencraftTest\b18\Pencraft-Setup-build18.exe'
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest -UseBasicParsing -Uri http://10.0.2.2:8089/Pencraft-Setup-build18.exe -OutFile $setup
  $setupHash = (Get-FileHash $setup -Algorithm SHA256).Hash
  $setupSize = (Get-Item $setup).Length
  Say ("REINSTALL setupHash=$setupHash size=$setupSize hashMatch=$($setupHash -eq $expectSetup)")
  $uiaBefore = ''; $asarBefore = ''
  if (Test-Path "$app\resources\pencraft-uia.exe") { $uiaBefore = (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash }
  if (Test-Path "$app\resources\app.asar") { $asarBefore = (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash }
  Say ("REINSTALL installedBefore appExe=$(Test-Path "$app\Pencraft.exe") uiaHash=$uiaBefore uiaMatch=$($uiaBefore -eq $expectUia) asarHash=$asarBefore asarMatch=$($asarBefore -eq $expectAsar)")
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  $uninst = "$app\Uninstall Pencraft.exe"
  $uninstExists = Test-Path $uninst
  $uninstExit = 'not-run'
  if ($uninstExists) {
    $p = Start-Process -FilePath $uninst -ArgumentList '/S' -PassThru -Wait
    $uninstExit = $p.ExitCode
  }
  Start-Sleep -Seconds 6
  $appGone = -not (Test-Path "$app\Pencraft.exe")
  $uiaGone = -not (Test-Path "$app\resources\pencraft-uia.exe")
  Say ("REINSTALL uninstall uninstallerExists=$uninstExists exit=$uninstExit appExeGone=$appGone uiaGone=$uiaGone dirExists=$(Test-Path $app)")
  $inst = Start-Process -FilePath $setup -ArgumentList '/S' -PassThru -Wait
  Start-Sleep -Seconds 2
  $installedExe = Test-Path "$app\Pencraft.exe"
  $uiaAfter = ''; $asarAfter = ''
  if (Test-Path "$app\resources\pencraft-uia.exe") { $uiaAfter = (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash }
  if (Test-Path "$app\resources\app.asar") { $asarAfter = (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash }
  Say ("REINSTALL install exit=$($inst.ExitCode) appExe=$installedExe uiaHash=$uiaAfter uiaMatch=$($uiaAfter -eq $expectUia) asarHash=$asarAfter asarMatch=$($asarAfter -eq $expectAsar)")
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
  $pcount = @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  $actionOk = $false; $detail = ''
  if ($null -eq $w) { $detail = 'fixture-not-found' } else {
    $script:fh = [IntPtr]$w.Current.NativeWindowHandle
    Focus-Window $script:fh | Out-Null
    $setupOk = SetEd 'Editor A' $BASE
    if (-not $setupOk) { $detail = 'setup-failed' } else {
      if (-not (HoverAt 88 137 8000)) { $detail = 'card-not-open' } else {
        [void](ClickCard 'Accept')
        $t = WaitEd 'Editor A' $ACC 9000; $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; UndoCombo
        $u = (WaitEd 'Editor A' $BASE 4000) -eq $BASE
        $actionOk = ($t -eq $ACC) -and $cl -and $u
        $detail = "procs=$pcount exact=$($t -eq $ACC) closed=$cl undo=$u text=[$t]"
      }
    }
  }
  Say ("REINSTALL post action result=" + $(if($actionOk){'PASS'}else{'FAIL'}) + " " + $detail)
  $all = ($setupHash -eq $expectSetup) -and $appGone -and $uiaGone -and ($inst.ExitCode -eq 0) -and $installedExe -and ($uiaAfter -eq $expectUia) -and ($asarAfter -eq $expectAsar) -and ($pcount -gt 0) -and $actionOk
  Say ("QA-REINSTALL SUMMARY result=" + $(if($all){'PASS'}else{'FAIL'}) + " setupMatch=$($setupHash -eq $expectSetup) appGone=$appGone uiaGone=$uiaGone installExit=$($inst.ExitCode) uiaMatch=$($uiaAfter -eq $expectUia) asarMatch=$($asarAfter -eq $expectAsar) action=$actionOk")
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
