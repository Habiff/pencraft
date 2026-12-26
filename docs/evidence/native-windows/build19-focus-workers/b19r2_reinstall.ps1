$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$LogDir = 'C:\PencraftTest\logs\b19'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = 'C:\PencraftTest\logs\b19\reinstall-r2.log'
Remove-Item $LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b19\runner-reinstall-r2.log -Append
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
function ClickCard([string]$action) {
  $r = CardRect; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function UndoCombo { [Ui]::Combo(0x11, 0x5A) }
try {
  Say ("B19R2-REINSTALL begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $expectSetup = '84562CDB7A966DC4773CA4C2C88823BCADC5358D68EC77EBEF886206B29A01E7'
  $expectSetupSize = 216650811
  $expectUia = 'A6C7176E8F45BA403537F2CBB8B5A235A7E53AAF30BE275B22A9BE6121534AA7'
  $expectAsar = 'E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D'
  $setup = 'C:\PencraftTest\b19\Pencraft-Setup-build19r2.exe'
  $ProgressPreference = 'SilentlyContinue'
  New-Item -ItemType Directory -Force -Path (Split-Path $setup) | Out-Null
  Invoke-WebRequest -UseBasicParsing -Uri http://10.0.2.2:8089/Pencraft-Setup-build19r2.exe -OutFile $setup
  $setupHash = (Get-FileHash $setup -Algorithm SHA256).Hash
  $setupSize = (Get-Item $setup).Length
  Say ("REINSTALL setupHash=$setupHash size=$setupSize hashMatch=$($setupHash -eq $expectSetup) sizeMatch=$($setupSize -eq $expectSetupSize)")
  $uiaBefore = ''; $asarBefore = ''
  if (Test-Path "$app\resources\pencraft-uia.exe") { $uiaBefore = (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash }
  if (Test-Path "$app\resources\app.asar") { $asarBefore = (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash }
  Say ("REINSTALL installedBefore appExe=$(Test-Path "$app\Pencraft.exe") uiaHash=$uiaBefore isBuild19iter1=$($uiaBefore -eq 'A045B519254D835208843A3174F8EDEB3B283EB714233618DB0A6B88FD01F045') asarHash=$asarBefore asarMatch=$($asarBefore -eq $expectAsar)")
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'wpf_fixture|decoy\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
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
  Say ("REINSTALL install exit=$($inst.ExitCode) appExe=$installedExe uiaHash=$uiaAfter uiaSize=$((Get-Item "$app\resources\pencraft-uia.exe").Length) uiaMatch=$($uiaAfter -eq $expectUia) asarHash=$asarAfter asarMatch=$($asarAfter -eq $expectAsar)")
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log','trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p (Join-Path $d ($f + '.b19-iter1')) -Force }
  }
  $env:PENCRAFT_TRACE = '1'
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
      [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
      [Ui]::MoveAbs(88, 137)
      $hoverMs = 0
      if (WaitCard 4200) { $hoverMs = 4200 } elseif (WaitCard 4000) { $hoverMs = 8200 }
      if (-not (CardOpen)) { $detail = 'card-not-open' } else {
        [void](ClickCard 'Accept')
        $t = WaitEd 'Editor A' $ACC 9000; $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; UndoCombo
        $u = (WaitEd 'Editor A' $BASE 4000) -eq $BASE
        $actionOk = ($t -eq $ACC) -and $cl -and $u
        $detail = "procs=$pcount hoverBudgetMs=$hoverMs exact=$($t -eq $ACC) closed=$cl undo=$u text=[$t]"
      }
    }
  }
  Say ("REINSTALL post action result=" + $(if($actionOk){'PASS'}else{'FAIL'}) + " " + $detail)
  $all = ($setupHash -eq $expectSetup) -and ($setupSize -eq $expectSetupSize) -and $appGone -and $uiaGone -and ($inst.ExitCode -eq 0) -and $installedExe -and ($uiaAfter -eq $expectUia) -and ($asarAfter -eq $expectAsar) -and ($pcount -gt 0) -and $actionOk
  Say ("B19R2-REINSTALL SUMMARY result=" + $(if($all){'PASS'}else{'FAIL'}) + " setupMatch=$($setupHash -eq $expectSetup) sizeMatch=$($setupSize -eq $expectSetupSize) appGone=$appGone uiaGone=$uiaGone installExit=$($inst.ExitCode) uiaMatch=$($uiaAfter -eq $expectUia) asarMatch=$($asarAfter -eq $expectAsar) action=$actionOk")
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
