$ErrorActionPreference = 'Continue'
. C:\PencraftTest\ui.ps1

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W32 {
  [StructLayout(LayoutKind.Sequential)] public struct WRECT { public int L; public int T; public int R; public int B; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out WRECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  public static IntPtr HwndByTitle(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.ToString() == title) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string CardRect() {
    var h = HwndByTitle("Pencraft suggestion");
    if (h == IntPtr.Zero || !IsWindowVisible(h)) return "";
    WRECT r; GetWindowRect(h, out r);
    if ((r.R - r.L) <= 0) return "";
    return r.L + "," + r.T + "," + (r.R - r.L) + "x" + (r.B - r.T);
  }
}
"@
$Log = 'C:\PencraftTest\logs\b17stress\specials.log'
Remove-Item $Log -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b17stress\runner-specials.log -Append
function State([string]$s) { for ($i=0; $i -lt 25; $i++) { try { [IO.File]::WriteAllText('C:\PencraftTest\state.txt', $s); return } catch { Start-Sleep -Milliseconds 120 } } }
function Say([string]$l) { Add-Content -Path $Log -Value $l -Encoding UTF8; Write-Output $l }
$BASE_A = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$FIX_A = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$FIX_A2 = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
function CardVisible() { if ([W32]::CardRect() -eq '') { return $null }; $h = [W32]::HwndByTitle('Pencraft suggestion'); try { return [System.Windows.Automation.AutomationElement]::FromHandle($h) } catch { return $null } }
function Set-Editor([string]$name, [string]$text) {
  for ($t=0; $t -lt 8; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 300 }
  Start-Sleep -Milliseconds 200
  $r = Get-EditorRect $name
  [Ui]::Click([int]($r[0] + 250), [int]($r[1] + 22)); Start-Sleep -Milliseconds 350
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E)
  if ($text.Length -gt 43) { [Ui]::TypeText($text.Substring(0, 43)); Start-Sleep -Milliseconds 2400; [Ui]::TypeText($text.Substring(43)) } else { [Ui]::TypeText($text) }
  Start-Sleep -Milliseconds 4500
}
function HoverAndCard([int]$x, [int]$y) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 200
  $deadline = (Get-Date).AddMilliseconds(9000)
  while ((Get-Date) -lt $deadline) {
    $u = Find-NamedWindow 'Pencraft underlines' 0
    if ($null -ne $u) { try { $r = $u.Current.BoundingRectangle; if ($r.Width -gt 0 -and $x -ge $r.X -and $x -le ($r.X + $r.Width) -and $y -ge $r.Y -and $y -le ($r.Y + $r.Height)) { break } } catch {} }
    Start-Sleep -Milliseconds 150
  }
  $c = $null
  [Ui]::MoveAbs($x, $y)
  $wait = (Get-Date).AddMilliseconds(3500)
  while ($null -eq $c -and (Get-Date) -lt $wait) { Start-Sleep -Milliseconds 150; $c = CardVisible }
  if ($null -eq $c) {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitCardClosed)
    [Ui]::MoveAbs(($x + 2), ($y - 1))
    $wait = (Get-Date).AddMilliseconds(3500)
    while ($null -eq $c -and (Get-Date) -lt $wait) { Start-Sleep -Milliseconds 150; $c = CardVisible }
  }
  return $c
}
function ClickCard($card, [int]$offX, [int]$offY) {
  $r = $card.Current.BoundingRectangle
  [Ui]::MoveAbs([int]($r.X + $offX), [int]($r.Y + $offY)); Start-Sleep -Milliseconds 420
  [Ui]::Click([int]($r.X + $offX), [int]($r.Y + $offY))
}
function WaitCardClosed() {
  for ($i=0; $i -lt 40; $i++) { Start-Sleep -Milliseconds 250; $w = Find-NamedWindow 'Pencraft suggestion' 0; if ($null -eq $w) { return $true }; try { if ([int]$w.Current.BoundingRectangle.Width -eq 0) { return $true } } catch {} }
  return $false
}
function InvokeCardButton($card, [string]$prefix) {
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  for ($try = 0; $try -lt 14; $try++) {
    try {
      $btns = $card.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
      foreach ($b in $btns) {
        try {
          $nm = $b.Current.Name
          if ($nm -like ($prefix + '*')) {
            $p = $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
            $p.Invoke()
            return $nm
          }
        } catch {}
      }
    } catch {}
    Start-Sleep -Milliseconds 400
  }
  return 'button-not-found'
}
function CardText() {
  $c = CardVisible
  if ($null -eq $c) { return '' }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
  $out = ''
  try { foreach ($t in $c.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) { try { $out += $t.Current.Name + ' | ' } catch {} } } catch {}
  return $out
}
try {
  Say ('SPECIAL begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $ra = Get-EditorRect 'Editor A'; $rb = Get-EditorRect 'Editor B'
  # S1 stale suggestion: open card, type into the field, card must close and text must stay as typed
  Set-Editor 'Editor A' $BASE_A
  $card = HoverAndCard ([int]($ra[0] + 20)) ([int]($ra[1] + 22))
  if ($null -eq $card) { Say 'SPECIAL s1-stale-typing result=FAIL detail=card-not-open' } else {
    [Ui]::Combo(0x11, 0x24); Start-Sleep -Milliseconds 250
    [Ui]::TypeText('X '); Start-Sleep -Milliseconds 2000
    $closed = WaitCardClosed
    $a = (Get-EditorText 'Editor A').Trim()
    $expect = 'X ' + $BASE_A
    $ok = $closed -and ($a -eq $expect)
    Say ("SPECIAL s1-stale-typing result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=closed=$closed text-as-typed=$($a -eq $expect) actual=[$a]")
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  # S2 protected password field
  for ($t=0; $t -lt 8; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 300 }
  $rp = Get-EditorRect 'Password'
  [Ui]::Click([int]($rp[0] + 250), [int]($rp[1] + 22)); Start-Sleep -Milliseconds 350
  [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x2E, 0x2E)
  [Ui]::TypeText('Teh quik brown fox'); Start-Sleep -Milliseconds 4000
  $u = Find-NamedWindow 'Pencraft underlines' 0
  $underPw = $false
  if ($null -ne $u) { try { $r = $u.Current.BoundingRectangle; if ($r.Width -gt 0 -and $r.Y -ge ($rp[1] - 10) -and $r.Y -le ($rp[1] + $rp[3])) { $underPw = $true } } catch {} }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 200
  [Ui]::MoveAbs([int]($rp[0] + 20), [int]($rp[1] + 22)); Start-Sleep -Milliseconds 1200
  $cp = CardVisible
  $ok = (-not $underPw) -and ($null -eq $cp)
  Say ("SPECIAL s2-protected-password result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=underline-over-password=$underPw card=$([bool]$cp)")
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  # S3 repeated corrections on the same unchanged field without retyping
  Set-Editor 'Editor A' $BASE_A
  $card = HoverAndCard ([int]($ra[0] + 20)) ([int]($ra[1] + 22))
  if ($null -eq $card) { Say 'SPECIAL s3-repeated-corrections result=FAIL detail=first-card-not-open' } else {
    ClickCard $card 173 168
    $closed1 = WaitCardClosed
    $a1 = (Get-EditorText 'Editor A').Trim()
    Start-Sleep -Milliseconds 800
    $u3 = Find-NamedWindow 'Pencraft underlines' 0
    $uRect = 'none'
    if ($null -ne $u3) { try { $r3 = $u3.Current.BoundingRectangle; $uRect = "$([int]$r3.X),$([int]$r3.Y),$([int]$r3.Width)x$([int]$r3.Height)" } catch {} }
    $card2 = $null
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 200
    $scanEnd = (Get-Date).AddSeconds(20)
    $sx = 14
    while ($null -eq $card2 -and (Get-Date) -lt $scanEnd -and $sx -lt 940) {
      [Ui]::MoveAbs([int]($ra[0] + $sx), [int]($ra[1] + 22)); Start-Sleep -Milliseconds 110
      $card2 = CardVisible
      $sx += 12
    }
    if ($null -ne $card2) { Start-Sleep -Milliseconds 700 }
    if ($null -eq $card2) { Say ("SPECIAL s3-repeated-corrections result=FAIL detail=second-card-not-open after1=$($a1 -eq $FIX_A) underline=$uRect") } else {
      $c2text = CardText
      ClickCard $card2 58 168
      $closed2 = WaitCardClosed
      $a2 = (Get-EditorText 'Editor A').Trim()
      Start-Sleep -Milliseconds 500
      [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 900
      $u1 = (Get-EditorText 'Editor A').Trim()
      [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 900
      $u2 = (Get-EditorText 'Editor A').Trim()
      $ok = $closed1 -and $closed2 -and ($a1 -eq $FIX_A) -and ($a2 -eq $FIX_A2) -and ($u1 -eq $FIX_A) -and ($u2 -eq $BASE_A)
      Say ("SPECIAL s3-repeated-corrections result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=closed1=$closed1 first=$($a1 -eq $FIX_A) closed2=$closed2 second=$($a2 -eq $FIX_A2) undo1=$($u1 -eq $FIX_A) undo2=$($u2 -eq $BASE_A) underline=$uRect card2=[$c2text]")
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  # S4 focus switch closes the card
  Set-Editor 'Editor A' $BASE_A
  $card = HoverAndCard ([int]($ra[0] + 20)) ([int]($ra[1] + 22))
  if ($null -eq $card) { Say 'SPECIAL s4-focus-switch result=FAIL detail=card-not-open' } else {
    [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 1200
    $closed = WaitCardClosed
    $a = (Get-EditorText 'Editor A').Trim()
    $ok = $closed -and ($a -eq $BASE_A)
    Say ("SPECIAL s4-focus-switch result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=closed=$closed field-unchanged=$($a -eq $BASE_A)")
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  # S5 alternating fields in one sequence without retyping
  Set-Editor 'Editor B' $BASE_B
  $card = HoverAndCard ([int]($rb[0] + 20)) ([int]($rb[1] + 22))
  if ($null -eq $card) { Say 'SPECIAL s5-cross-field result=FAIL detail=cardB-not-open' } else {
    ClickCard $card 58 168
    $closed1 = WaitCardClosed
    $b1 = (Get-EditorText 'Editor B').Trim()
    for ($t=0; $t -lt 8; $t++) { if (Focus-Window $script:fh) { break }; Start-Sleep -Milliseconds 300 }
    [Ui]::Click([int]($ra[0] + 700), [int]($ra[1] + 60)); Start-Sleep -Milliseconds 700
    $card2 = HoverAndCard ([int]($ra[0] + 20)) ([int]($ra[1] + 22))
    if ($null -eq $card2) { Say ("SPECIAL s5-cross-field result=FAIL detail=cardA-not-open fixedB=$($b1 -eq ($BASE_B.Replace('Teh','The')))") } else {
      ClickCard $card2 173 168
      $closed2 = WaitCardClosed
      $a2 = (Get-EditorText 'Editor A').Trim()
      $ok = $closed1 -and $closed2 -and ($b1 -eq $BASE_B.Replace('Teh','The')) -and ($a2 -eq $FIX_A)
      Say ("SPECIAL s5-cross-field result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=closed1=$closed1 fixedB=$($b1 -eq $BASE_B.Replace('Teh','The')) closed2=$closed2 fixedA=$($a2 -eq $FIX_A)")
    }
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
  # S6 UIA InvokePattern on Accept
  Set-Editor 'Editor A' $BASE_A
  $card = HoverAndCard ([int]($ra[0] + 20)) ([int]($ra[1] + 22))
  if ($null -eq $card) { Say 'SPECIAL s6-uia-accept result=FAIL detail=card-not-open' } else {
    [Ui]::MoveAbs([int]($ra[0] + 20), [int]($ra[1] + 22)); Start-Sleep -Milliseconds 500
    $card = CardVisible
    $inv = 'no-card'
    if ($null -ne $card) { $inv = InvokeCardButton $card 'Accept' }
    $closed = WaitCardClosed
    Start-Sleep -Milliseconds 500
    $a = (Get-EditorText 'Editor A').Trim()
    $expect = $BASE_A.Replace('Teh','The')
    $ok = $closed -and ($a -eq $expect)
    Say ("SPECIAL s6-uia-accept result=" + $(if ($ok) {'PASS'} else {'FAIL'}) + " detail=invoked=$inv closed=$closed text=$($a -eq $expect) actual=[$a]")
  }
} catch { Say ("ERROR " + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
