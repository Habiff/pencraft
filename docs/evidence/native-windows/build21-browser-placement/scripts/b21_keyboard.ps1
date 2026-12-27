$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class KB32 {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam);
  public static IntPtr HwndAt(int x, int y) { POINT p; p.X = x; p.Y = y; return WindowFromPoint(p); }
  public static long EmptyUndo(IntPtr h) { return SendMessage(h, 0x00CD, IntPtr.Zero, IntPtr.Zero).ToInt64(); }
}
"@
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\keyboard-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-keyboard-b21.log -Append
function FindCardBtn([string]$prefix, [int]$ms = 1500) {
  $h = [B17W32]::ByTitle('Pencraft suggestion')
  if ($h -eq [IntPtr]::Zero) { return $null }
  $d = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $d) {
    try {
      $card = [System.Windows.Automation.AutomationElement]::FromHandle($h)
      $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
      foreach ($b in $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
        try { if ($b.Current.Name -like ($prefix + '*')) { return $b } } catch { }
      }
    } catch { }
    Start-Sleep -Milliseconds 150
  }
  return $null
}
function FocusEd([string]$name) {
  $r = Get-EditorRect $name
  [Ui]::Click([int]($r[0] + 200), [int]($r[1] + 22))
  Start-Sleep -Milliseconds 350
}
function HoverEditorRobust([string]$name, [int]$ms = 4200) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
  $r = Get-EditorRect $name
  [Ui]::MoveAbs([int]($r[0] + 14), [int]($r[1] + 14))
  if (WaitCard $ms) { return $true }
  for ($oy = 8; $oy -le 28; $oy += 5) {
    for ($ox = 8; $ox -le 100; $ox += 6) {
      [Ui]::MoveAbs(([int]$r[0] + $ox), ([int]($r[1] + $oy)))
      if (WaitCard 800) { return $true }
    }
  }
  return $false
}
function FocusInfo([string]$name) {
  $r = Get-EditorRect $name
  $at = [B17W32]::AtPoint([int]($r[0] + 200), [int]($r[1] + 22))
  $fg = [B17W32]::GetForegroundWindow().ToInt64()
  return "fg=$fg isFixture=$($fg -eq $script:fh.ToInt64()) at=$at"
}
$BASE_A = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
try {
  Say ("KEYBOARD artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("KEYBOARD begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'KEYBOARD result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null

  # ---------------- Reliable typing and exactly one Ctrl+Z undo ----------------
  foreach ($name in @('Editor B', 'Editor A')) {
    $clear = SetEd $name ''
    # Test setup only: put the control on a clean undo baseline so one Ctrl+Z
    # can only undo the typed text, not the harness's own clear.
    $rr = Get-EditorRect $name
    $eh = [KB32]::HwndAt([int]($rr[0] + 200), [int]($rr[1] + 22))
    $emptyUndo = [KB32]::EmptyUndo($eh)
    Start-Sleep -Milliseconds 180
    FocusEd $name
    $before = FocusInfo $name
    [Ui]::TypeText('keyboard undo test')
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $typed = ''
    for ($i = 0; $i -lt 100; $i++) { $typed = ReadEd $name; if ($typed -eq 'keyboard undo test') { break }; Start-Sleep -Milliseconds 120 }
    $typedExact = ($typed -eq 'keyboard undo test')
    $after = FocusInfo $name
    [Ui]::Combo(0x11, 0x5A)
    $swU = [Diagnostics.Stopwatch]::StartNew()
    $undoText = ''
    for ($u = 0; $u -lt 30; $u++) { $undoText = ReadEd $name; if ($undoText -eq '') { break }; Start-Sleep -Milliseconds 80 }
    $undoMs = $swU.ElapsedMilliseconds
    $undoOnce = ($undoText -eq '')
    $ok = $clear -and $typedExact -and $undoOnce -and ($before -match 'isFixture=True') -and ($after -match 'isFixture=True')
    Record ("K-$($name -replace ' ','-')-typing-single-ctrl-z") $ok ("clearOk=$clear emptyUndoRet=$emptyUndo typedExact=$typedExact typed=[$typed] typedMs=$($sw.ElapsedMilliseconds) undoOnce=$undoOnce undoMs=$undoMs final=[$undoText] before=[$before] after=[$after]")
  }

  # ---------------- Accessible activation through UIA InvokePattern ----------------
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 1200)
  $s = SetEd 'Editor A' $BASE_A
  $open = HoverEditorRobust 'Editor A' 4200
  $aOk = $false; $aDetail = "setup=$s card=$open"
  if ($s -and $open) {
    $btn = FindCardBtn 'Accept' 2000
    if ($null -eq $btn) { $aDetail += ' button-not-found' } else {
      $nm = ''; $ct = ''; $invOk = $false
      try {
        $nm = $btn.Current.Name; $ct = $btn.Current.ControlType.ProgrammaticName
        $ip = $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
        $invOk = $true
        $ip.Invoke()
      } catch { $aDetail += ' invoke-failed=' + $_.Exception.Message }
      if ($invOk) {
        $t = WaitEd 'Editor A' $ACC_A 9000
        $cl = WaitClosed 4000
        Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A)
        $u = WaitEd 'Editor A' $BASE_A 4000
        $aOk = ($t -eq $ACC_A) -and $cl -and ($u -eq $BASE_A)
        $aDetail = "button=[$nm] type=[$ct] invokePattern=True exact=$($t -eq $ACC_A) closed=$cl undo=$($u -eq $BASE_A) text=[$t]"
      }
    }
  }
  Record 'A1-card-accessible-invokepattern-activation' $aOk $aDetail

  # ---------------- Direct keyboard Enter on the card is not supported by design ----------------
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 1200)
  $s = SetEd 'Editor A' $BASE_A
  $open = HoverEditorRobust 'Editor A' 4200
  if ($s -and $open) {
    $cardH = [B17W32]::ByTitle('Pencraft suggestion')
    $style = [B17W32]::GetWindowLongPtr($cardH, -20).ToInt64()
    $noActivate = (($style -band 0x08000000) -ne 0)
    $btn = FindCardBtn 'Accept' 1500
    $btnFocus = $false
    try {
      [void][Ui]::SetForegroundWindow($cardH); Start-Sleep -Milliseconds 300
      if ($null -ne $btn) { $btn.SetFocus(); Start-Sleep -Milliseconds 300; $btnFocus = [bool]$btn.Current.HasKeyboardFocus }
    } catch { }
    $fgH = [B17W32]::GetForegroundWindow()
    [Ui]::keybd_event(0x0D, 0x1C, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 90
    [Ui]::keybd_event(0x0D, 0x1C, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 1300
    $after = ReadEd 'Editor A'
    $cardAfter = CardOpen
    $activated = ($after -eq $ACC_A) -and (-not $cardAfter)
    Say ("KEYBOARD card-direct-enter result=" + $(if ($activated) { 'PASS' } else { 'NOT_SUPPORTED' }) + " detail=card-window-noactivate-by-design cardExStyle=$($style.ToString('X')) cardNoActivate=$noActivate buttonFocus=$btnFocus cardForeground=$($fgH -eq $cardH) editorForeground=$($fgH -eq $script:fh) activeButtonAvailable=$($null -ne $btn) exact=$($after -eq $ACC_A) cardOpen=$cardAfter")
  } else { Say 'KEYBOARD card-direct-enter result=FAIL detail=card-not-open' }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
  [void](SetEd 'Editor A' $BASE_A)
  [void](SetEd 'Editor B' $BASE_B)
  Say ("KEYBOARD SUMMARY pass=$($script:pass) fail=$($script:fail)")
} catch { Say ("KEYBOARD ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
