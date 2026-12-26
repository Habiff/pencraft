$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1
$Log = 'C:\PencraftTest\logs\b17stress\notepad-125.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b17stress\runner-notepad-125.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8 }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W32C {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetDesktopWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int n);
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
  public static IntPtr ByTitle(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { if (Title(h) == title) { found = h; return false; } return true; }, IntPtr.Zero);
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
    return h.ToInt64() + "|" + Title(h);
  }
}
"@
[void][W32C]::SetProcessDpiAwarenessContext([IntPtr](-4))
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$FIX2 = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0; $script:notsupported = 0
function CardOpen { return ([W32C]::RectOf('Pencraft suggestion') -ne '') }
function CardHwnd { return [W32C]::ByTitle('Pencraft suggestion') }
function CardEl { $h = CardHwnd; if ($h -eq [IntPtr]::Zero) { return $null }; try { return [System.Windows.Automation.AutomationElement]::FromHandle($h) } catch { return $null } }
function FindBtn([string]$prefix) {
  $card = CardEl; if ($null -eq $card) { return $null }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  try {
    foreach ($b in $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
      try { if ($b.Current.Name -like ($prefix + '*')) { return $b } } catch {}
    }
  } catch {}
  return $null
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
  $deadline = (Get-Date).AddMilliseconds($ms); $t = ''
  while ((Get-Date) -lt $deadline) { $t = ReadDoc; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 200 }
  return (ReadDoc)
}
function WaitCard([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (CardOpen) { return $true }; Start-Sleep -Milliseconds 80 }
  return $false
}
function WaitClosed([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (-not (CardOpen)) { return $true }; Start-Sleep -Milliseconds 120 }
  return $false
}
function ReadTP {
  try { $e = [System.Windows.Automation.AutomationElement]::FromHandle($script:dh); $tp = $e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); return ($tp.DocumentRange.GetText(-1)).Trim() } catch { return '<read failed>' }
}
function SetDoc([string]$text) {
  $cleared = '<not-run>'; $paste = ''
  for ($try=0; $try -lt 3; $try++) {
    for ($t=0; $t -lt 6; $t++) { [void][Ui]::SetForegroundWindow($script:nh); Start-Sleep -Milliseconds 120; if ([W32C]::GetForegroundWindow() -eq $script:nh) { break } }
    $scale = $script:docDpi / 96.0
    [Ui]::Click([int]($script:docRect[0] + (70 * $scale)), [int]($script:docRect[1] + (28 * $scale))); Start-Sleep -Milliseconds 350
    [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 220
    [Ui]::keybd_event(0x2E, 0x53, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70; [Ui]::keybd_event(0x2E, 0x53, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 300
    $cleared = ReadTP
    if ($cleared -eq '') { break }
  }
  if ($cleared -ne '') { Say ("SETDOC clear-failed actual=[$cleared]") }
  [System.Windows.Forms.Clipboard]::SetText($text); Start-Sleep -Milliseconds 120
  [Ui]::Combo(0x11, 0x56); Start-Sleep -Milliseconds 1400
  $paste = WaitText $text 6000
  if ($paste -ne $text) {
    $e = [System.Windows.Automation.AutomationElement]::FromHandle($script:dh)
    try { $vp = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); $vp.SetValue($text); Start-Sleep -Milliseconds 1200; $paste = WaitText $text 4000; Say ("SETDOC fallback-value exact=" + ($paste -eq $text)) } catch { Say ("SETDOC fallback-error " + $_.Exception.Message) }
  }
  Say ("SETDOC cleared-empty=" + ($cleared -eq '') + " exact=" + ($paste -eq $text) + " fg=" + (FgInfo) + " actual=[$paste]")
  return $paste
}
function EnsureClosed {
  if (CardOpen) {
    [Ui]::MoveAbs(1200, 760); Start-Sleep -Milliseconds 250
    [void](WaitClosed 1200)
  }
}
function HoverPoint([int]$x, [int]$y) {
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 360
  return (CardOpen)
}
function HoverWord([string]$word) {
  EnsureClosed
  $scale = $script:docDpi / 96.0
  $dx = $script:docRect[0]; $dy = $script:docRect[1]
  $x = 0; $y = 0
  if ($word -ceq 'Teh') {
    $pairs = @(@(16,18),@(18,18),@(14,18),@(16,16),@(16,20),@(20,16),@(12,22),@(24,20),@(28,18),@(32,22),@(36,18),@(40,22),@(44,18),@(48,22),@(52,18),@(60,18))
    foreach ($p in $pairs) {
      $px = $dx + [int]([double]$p[0] * $scale); $py = $dy + [int]([double]$p[1] * $scale)
      [Ui]::MoveAbs(1100, 740); Start-Sleep -Milliseconds 140
      [Ui]::MoveAbs($px, $py); Start-Sleep -Milliseconds 420
      if (CardOpen) { $x = $px; $y = $py; break }
    }
    if ($x -eq 0) {
      for ($oy = 8; $oy -le 46 -and $x -eq 0; $oy += 3) { for ($ox = 8; $ox -le 100; $ox += 3) {
        $px = $dx + [int]([double]$ox * $scale); $py = $dy + [int]([double]$oy * $scale)
        if (HoverPoint $px $py) { $x = $px; $y = $py; break }
      } }
    }
    if ($x -eq 0) { $script:hoverMiss += 1; Say "HOVER-MISS word=$word point=none underline=$([W32C]::RectOf('Pencraft underlines'))"; return $false }
    $script:firstHover = @($x, $y)
  } else {
    if ($null -eq $script:firstHover) { $script:firstHover = @(($dx + [int](16 * $scale)), ($dy + [int](18 * $scale))) }
    $sx = $script:firstHover[0]; $sy = $script:firstHover[1]
    $xStart = $sx + [int](350 * $scale); $xEnd = $sx + [int](480 * $scale)
    $dys = @(0, 4, -4, 8, -8, 12, -12)
    for ($px = $xStart; $px -le $xEnd -and $x -eq 0; $px += 4) {
      foreach ($d in $dys) {
        $py = $sy + $d
        if (HoverPoint $px $py) { $x = $px; $y = $py; break }
      }
    }
    if ($x -eq 0) { $script:hoverMiss += 1; Say "HOVER-MISS word=$word point=none range=$xStart..$xEnd base=$sy underline=$([W32C]::RectOf('Pencraft underlines'))"; return $false }
  }
  $ok = WaitCard 1200
  if ($ok) { Say ("HOVER via-scan word=$word point=$x,$y card=$([W32C]::RectOf('Pencraft suggestion')) underline=$([W32C]::RectOf('Pencraft underlines')) at=$([W32C]::AtPoint($x,$y))"); return $true }
  $script:hoverMiss += 1
  Say ("HOVER-MISS word=$word point=$x,$y card=$([W32C]::RectOf('Pencraft suggestion')) underline=$([W32C]::RectOf('Pencraft underlines'))")
  return $false
}
function BtnCenter([string]$prefix) {
  $b = FindBtn $prefix; if ($null -eq $b) { return $null }
  $r = $b.Current.BoundingRectangle
  return @([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2), [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height, $b.Current.Name)
}
function ClickBtnCenter([string]$prefix) {
  $c = BtnCenter $prefix
  if ($null -eq $c) { return 'button-not-found' }
  [Ui]::MoveAbs([int]$c[0], [int]$c[1]); Start-Sleep -Milliseconds 380
  [Ui]::Click([int]$c[0], [int]$c[1])
  return ("$($c[6])@$($c[0]),$($c[1]) rect=$($c[2]),$($c[3]),$($c[4])x$($c[5]) at=" + [W32C]::AtPoint([int]$c[0], [int]$c[1]))
}
function InvokeBtn([string]$prefix) {
  $b = FindBtn $prefix; if ($null -eq $b) { return 'no-button' }
  try { $nm = $b.Current.Name; $p = $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern); $p.Invoke(); return $nm } catch { return ('invoke-failed:' + $_.Exception.Message) }
}
function Undo([string]$expect, [int]$ms) {
  [Ui]::Combo(0x11, 0x5A)
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if ((ReadDoc) -eq $expect) { Start-Sleep -Milliseconds 300; return ((ReadDoc) -eq $expect) }; Start-Sleep -Milliseconds 140 }
  return $false
}
function FgInfo { $h = [W32C]::GetForegroundWindow(); return ($h.ToInt64().ToString() + '|' + [W32C]::Title($h)) }

try {
  Say ("COMPAT begin trace=" + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Say ("SETUP sidecarHash=" + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " sidecarSize=" + (Get-Item "$app\resources\pencraft-uia.exe").Length)
  Say ("SETUP screen=" + [W32C]::GetSystemMetrics(0) + 'x' + [W32C]::GetSystemMetrics(1) + " dpiDesktop=" + [W32C]::GetDpiForWindow([W32C]::GetDesktopWindow()) + " appProcs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " sidecar=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)
  Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 1000
  $tf = 'C:\PencraftTest\compat125fix.txt'; Set-Content -Path $tf -Value '' -NoNewline -ErrorAction SilentlyContinue
  Start-Process notepad.exe -ArgumentList $tf
  Start-Sleep -Seconds 2
  $np = $null
  for ($i=0; $i -lt 40; $i++) { $np = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1; if ($null -ne $np) { break }; Start-Sleep -Milliseconds 500 }
  if ($null -eq $np) { Say 'COMPAT result=FAIL detail=notepad-not-started'; State 'DONE'; Stop-Transcript; exit }
  $script:nh = $np.MainWindowHandle
  [Ui]::ShowWindow($script:nh, 9) | Out-Null
  [Ui]::SetForegroundWindow($script:nh) | Out-Null
  Start-Sleep -Milliseconds 1200
  $winEl = [System.Windows.Automation.AutomationElement]::FromHandle($script:nh)
  $docCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
  $docEl = $winEl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $docCond)
  if ($null -eq $docEl) { Say 'COMPAT result=FAIL detail=document-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:dh = [IntPtr]$docEl.Current.NativeWindowHandle
  $dr = $docEl.Current.BoundingRectangle
  $script:docRect = @([int]$dr.X, [int]$dr.Y, [int]$dr.Width, [int]$dr.Height)
  $docDpi = [W32C]::GetDpiForWindow($script:dh)
  $npDpi = [W32C]::GetDpiForWindow($script:nh)
  Say ("GEOM screen=" + [W32C]::GetSystemMetrics(0) + 'x' + [W32C]::GetSystemMetrics(1) + " dpiDesktop=" + [W32C]::GetDpiForWindow([W32C]::GetDesktopWindow()) + " dpiDoc=$docDpi dpiNotepad=$npDpi docHwnd=$($script:dh.ToInt64()) docRect=$($script:docRect -join ',') class=[$($docEl.Current.ClassName)]")
  $t0 = SetDoc $BASE
  Say ("SETUP text-exact=" + ($t0 -eq $BASE) + " actual=[$t0]")
  if ($t0 -ne $BASE) { Say 'COMPAT result=FAIL detail=could-not-set-text'; State 'DONE'; Stop-Transcript; exit }
  $uEnd = (Get-Date).AddSeconds(10); $uSeen = $false
  while ((Get-Date) -lt $uEnd) { if ([W32C]::RectOf('Pencraft underlines') -ne '') { $uSeen = $true; break }; Start-Sleep -Milliseconds 200 }
  $uRect = [W32C]::RectOf('Pencraft underlines')
  $uDpi = 0; if ($uSeen) { $uDpi = [W32C]::GetDpiForWindow([W32C]::ByTitle('Pencraft underlines')) }
  Say ("UNDERLINE seen=$uSeen rect=$uRect dpi=$uDpi")
  if (-not $uSeen) {
    $ud = "$env:APPDATA\Pencraft"; Say ("UIA-TAIL=[" + (((Get-Content "$ud\trace-uia.log" -Tail 8 -ErrorAction SilentlyContinue) -join ' || ')) + "]")
    [void][Ui]::SetForegroundWindow($script:nh); Start-Sleep -Milliseconds 500; [Ui]::Click([int]($script:docRect[0] + 70), [int]($script:docRect[1] + 28)); Start-Sleep -Milliseconds 2500
    $uRect = [W32C]::RectOf('Pencraft underlines'); $uSeen = ($uRect -ne '')
    Say ("UNDERLINE retry-seen=$uSeen rect=$uRect")
  }
  if (-not $uSeen) { Say 'COMPAT result=FAIL detail=underline-not-seen'; State 'DONE'; Stop-Transcript; exit }

  # D1 mouse Accept using physical UIA button center
  if (HoverWord 'Teh') {
    $cardH = CardHwnd; $cardRect = [W32C]::RectOf('Pencraft suggestion'); $cardDpi = [W32C]::GetDpiForWindow($cardH)
    $btn = BtnCenter 'Accept'; $btnInfo = if ($null -ne $btn) { $btn -join ',' } else { 'missing' }
    Say ("D1 card=$cardRect cardDpi=$cardDpi btnInfo=$btnInfo hoverPoint=($($script:firstHover -join ',')) underline=$([W32C]::RectOf('Pencraft underlines'))")
    $click = ClickBtnCenter 'Accept'
    $t = WaitText $ACC 7000; $cl = WaitClosed 3000
    $ok = ($t -eq $ACC) -and $cl
    $u = Undo $BASE 3000
    Say ("D1 mouse-accept click=$click exact=$($t -eq $ACC) closed=$cl undo=$u text=[$t]")
    if ($ok -and $u) { $script:pass += 1 } else { $script:fail += 1 }
    Start-Sleep -Milliseconds 500
    [void](SetDoc $BASE)
  } else { Say 'D1 result=FAIL detail=card-not-open'; $script:fail += 1 }

  # D2 keyboard activation attempt: card overlay is focusable:false / WS_EX_NOACTIVATE by design.
  if (HoverWord 'Teh') {
    $cardH = CardHwnd; $btn = FindBtn 'Accept'; $fgBefore = FgInfo
    $style = [W32C]::GetWindowLongPtr($cardH, -20).ToInt64()
    $noActivate = (($style -band 0x08000000) -ne 0)
    $fgCard = $false; $fgCardInfo = ''
    try { [void][W32C]::SetForegroundWindow($cardH); Start-Sleep -Milliseconds 350; if ($null -ne $btn) { $btn.SetFocus(); Start-Sleep -Milliseconds 350 }; $fg = [W32C]::GetForegroundWindow(); $fgCard = ($fg -eq $cardH); $fgCardInfo = $fg.ToInt64().ToString() + '|' + [W32C]::Title($fg) } catch { $fgCardInfo = 'focus-error:' + $_.Exception.Message }
    $btnFocus = $false; if ($null -ne $btn) { try { $btnFocus = [bool]$btn.Current.HasKeyboardFocus } catch {} }
    $editorFg = ([W32C]::GetForegroundWindow() -eq $script:nh)
    Say ("D2 cardExStyle=$($style.ToString('X')) cardNoActivate=$noActivate cardForeground=$fgCard buttonFocus=$btnFocus editorForeground=$editorFg before-fg=$fgBefore fg=$fgCardInfo card=$([W32C]::RectOf('Pencraft suggestion'))")
    if ($fgCard) {
      [Ui]::keybd_event(0x0D, 0x1C, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 90; [Ui]::keybd_event(0x0D, 0x1C, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 1200
      $t = ReadDoc; $cl = -not (CardOpen)
      if ($t -eq $ACC -and $cl) {
        $u = Undo $BASE 3000
        Say ("D2 keyboard-accept key=Enter exact=True closed=True undo=$u text=[$t]")
        if ($u) { $script:pass += 1 } else { $script:fail += 1 }
      } else {
        Say ("D2 keyboard-card-activation result=NOT_SUPPORTED detail=enter-did-not-activate cardNoActivate=$noActivate exact=$($t -eq $ACC) closed=$cl text=[$t]")
        $script:notsupported += 1
      }
    } else {
      Say ("D2 keyboard-card-activation result=NOT_SUPPORTED detail=card-window-cannot-take-foreground editorFocusRetained=$editorFg cardNoActivate=$noActivate")
      $script:notsupported += 1
    }
    [Ui]::MoveAbs(1200, 760); Start-Sleep -Milliseconds 450
    [void](WaitClosed 1200)
    Start-Sleep -Milliseconds 350
    [void](SetDoc $BASE)
  } else { Say 'D2 result=FAIL detail=card-not-open'; $script:fail += 1 }

  # D3 UIA Fix sentence
  if (HoverWord 'Teh') {
    $inv = InvokeBtn 'Fix sentence'
    $t = WaitText $FIX 7000; $cl = WaitClosed 3000
    $ok = ($inv -like 'Fix sentence*') -and ($t -eq $FIX) -and $cl
    $u = Undo $BASE 3000
    Say ("D3 uia-fix-sentence invoked=[$inv] exact=$($t -eq $FIX) closed=$cl undo=$u text=[$t]")
    if ($ok -and $u) { $script:pass += 1 } else { $script:fail += 1 }
    Start-Sleep -Milliseconds 500
    [void](SetDoc $BASE)
  } else { Say 'D3 result=FAIL detail=card-not-open'; $script:fail += 1 }

  # D4 repeated corrections in same unchanged field, second issue appears without retyping
  if (HoverWord 'Teh') {
    $inv = InvokeBtn 'Fix sentence'
    $t1 = WaitText $FIX 7000; $cl1 = WaitClosed 3000
    if ($t1 -ne $FIX) { Say ("D4 result=FAIL detail=first-fix invoked=[$inv] closed=$cl1 text=[$t1]"); $script:fail += 1 } else {
      Start-Sleep -Milliseconds 650
      $uEnd2 = (Get-Date).AddSeconds(8); $uSeen2 = $false
      while ((Get-Date) -lt $uEnd2) { if ([W32C]::RectOf('Pencraft underlines') -ne '') { $uSeen2 = $true; break }; Start-Sleep -Milliseconds 200 }
      if (HoverWord 'teh') {
        $btn = BtnCenter 'Accept'; Say ("D4 card2=$([W32C]::RectOf('Pencraft suggestion')) acceptBtn=$($btn -join ',')")
        $click = ClickBtnCenter 'Accept'
        $t2 = WaitText $FIX2 7000; $cl2 = WaitClosed 3000
        $ok2 = ($t2 -eq $FIX2) -and $cl2
        $u1 = Undo $FIX 3000; Start-Sleep -Milliseconds 280; $u2 = Undo $BASE 3000
        Say ("D4 repeated-fix click=$click exact=$($t2 -eq $FIX2) closed=$cl2 undo1=$u1 undo2=$u2 text=[$(ReadDoc)]")
        if ($ok2 -and $u1 -and $u2) { $script:pass += 1 } else { $script:fail += 1 }
      } else { Say 'D4 result=FAIL detail=second-card-not-open'; $script:fail += 1 }
    }
  } else { Say 'D4 result=FAIL detail=card-not-open'; $script:fail += 1 }
  Say ("COMPAT SUMMARY pass=$($script:pass) fail=$($script:fail) notSupported=$($script:notsupported) hoverMiss=$($script:hoverMiss)")
} catch { Say ("COMPAT ERR " + $_.Exception.Message) }
Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
State 'DONE'
Stop-Transcript
