$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class KB21 {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam);
  public static IntPtr HwndAt(int x, int y) { POINT p; p.X = x; p.Y = y; return WindowFromPoint(p); }
  public static long EmptyUndo(IntPtr h) { return SendMessage(h, 0x00CD, IntPtr.Zero, IntPtr.Zero).ToInt64(); }
}
"@
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\keyboard-undo-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-keyboard-undo-b21.log -Append
function FocusEd([string]$name) {
  $r = Get-EditorRect $name
  [Ui]::Click([int]($r[0] + 200), [int]($r[1] + 22))
  Start-Sleep -Milliseconds 350
}
function FocusInfo([string]$name) {
  $r = Get-EditorRect $name
  $fg = [B17W32]::GetForegroundWindow().ToInt64()
  return "fg=$fg isFixture=$($fg -eq $script:fh.ToInt64()) editor=$name"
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
function HoverSecondA([int]$ms = 4200) {
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
  $r = Get-EditorRect 'Editor A'
  for ($x = [int]$r[0] + 350; $x -le [int]$r[0] + 560; $x += 4) {
    foreach ($dy in @(14, 22, 30)) {
      [Ui]::MoveAbs($x, [int]($r[1] + $dy))
      if (WaitCard 900) { return $true }
    }
  }
  return $false
}
$BASE_A = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC_A = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
$FIX_A = 'The quick brown fox jumps over the lazy dog. Then teh cat sleep.'
$FIX2_A = 'The quick brown fox jumps over the lazy dog. Then the cat sleep.'
$BASE_B = 'Teh quick brown fox jump over the lazy dog.'
$ACC_B = 'The quick brown fox jump over the lazy dog.'
$FIX_B = 'The quick brown fox jumps over the lazy dog.'
$DRAFT = 'They shipped the draft yesterday.'
$DRAFT_ERR = $BASE_A
$DRAFT_FIX = $FIX_A
$TYPED = ' more'
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
function WaitText([string]$name, [string]$expect, [int]$ms = 4500) {
  $deadline = (Get-Date).AddMilliseconds($ms); $t = ''
  while ((Get-Date) -lt $deadline) { $t = ReadEd $name; if ($t -eq $expect) { return $true }; Start-Sleep -Milliseconds 90 }
  return $false
}
try {
  Say ("KEYBOARD-UNDO artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("KEYBOARD-UNDO begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'KEYBOARD-UNDO result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null

  foreach ($name in @('Editor A', 'Editor B')) {
    $tag = $name -replace ' ', '-'
    # K1: pre-existing draft, clean undo baseline via EM_EMPTYUNDOBUFFER, real typing, one Ctrl+Z.
    $setDraft = SetEd $name $DRAFT
    $rr = Get-EditorRect $name
    $eh = [KB21]::HwndAt([int]($rr[0] + 200), [int]($rr[1] + 22))
    $empty = [KB21]::EmptyUndo($eh)
    Start-Sleep -Milliseconds 200
    FocusEd $name
    [Ui]::Combo(0x11, 0x23)
    Start-Sleep -Milliseconds 250
    $before = FocusInfo $name
    [Ui]::TypeText($TYPED)
    $typedExact = WaitText $name ($DRAFT + $TYPED) 6000
    $typedNow = ReadEd $name
    $after = FocusInfo $name
    [Ui]::Combo(0x11, 0x5A)
    $undoOk = WaitText $name $DRAFT 3500
    $undoNow = ReadEd $name
    Record "K-$tag-draft-clean-baseline-typing-single-ctrl-z" ($setDraft -and ($typedNow -eq ($DRAFT + $TYPED)) -and $undoOk -and ($before -match 'isFixture=True') -and ($after -match 'isFixture=True')) ("setDraft=$setDraft emptyUndoRet=$empty typedExact=$typedExact typed=[$typedNow] undoRestoredDraft=$undoOk final=[$undoNow] before=[$before] after=[$after]")

    # K2: Pencraft Fix sentence on the seeded draft, then one real Ctrl+Z restores the draft.
    $s2 = SetEd $name $DRAFT_ERR
    $rr2 = Get-EditorRect $name
    $eh2 = [KB21]::HwndAt([int]($rr2[0] + 200), [int]($rr2[1] + 22))
    $empty2 = [KB21]::EmptyUndo($eh2)
    Start-Sleep -Milliseconds 200
    $open = HoverEditorRobust $name 4200
    $fixExact = $false; $closed = $false; $undoDraft = $false; $text = ''
    if ($s2 -and $open) {
      [void](ClickCardAction 'Fix')
      $fixExact = WaitText $name $DRAFT_FIX 9000
      $closed = WaitClosed 900
      $text = ReadEd $name
      if ($fixExact) {
        Start-Sleep -Milliseconds 260
        [Ui]::Combo(0x11, 0x5A)
        $undoDraft = WaitText $name $DRAFT_ERR 3500
      }
    }
    Record "K-$tag-draft-pencraft-fix-single-ctrl-z-restores-draft" ($s2 -and $open -and $fixExact -and $closed -and $undoDraft) ("setup=$s2 emptyUndoRet=$empty2 cardOpen=$open fixExact=$fixExact closed900=$closed undoRestoredDraft=$undoDraft fixed=[$text] final=[$(ReadEd $name)]")
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 1200)
  }

  # R-A: two consecutive corrections in the same untouched Editor A text, then two real Ctrl+Z undos.
  $s = SetEd 'Editor A' $BASE_A
  $open1 = HoverEditorRobust 'Editor A' 4200
  $fix1 = $false; $cl1 = $false; $open2 = $false; $fix2 = $false; $cl2 = $false; $u1 = $false; $u2 = $false
  if ($s -and $open1) {
    [void](ClickCardAction 'Fix')
    $fix1 = WaitText 'Editor A' $FIX_A 9000
    $cl1 = WaitClosed 900
    if ($fix1) {
      Start-Sleep -Milliseconds 800
      $open2 = HoverSecondA 4200
      if ($open2) {
        [void](ClickCardAction 'Accept')
        $fix2 = WaitText 'Editor A' $FIX2_A 9000
        $cl2 = WaitClosed 900
        if ($fix2) {
          Start-Sleep -Milliseconds 260
          [Ui]::Combo(0x11, 0x5A)
          $u1 = WaitText 'Editor A' $FIX_A 4000
          Start-Sleep -Milliseconds 280
          [Ui]::Combo(0x11, 0x5A)
          $u2 = WaitText 'Editor A' $BASE_A 4000
        }
      }
    }
  }
  Record 'K-Editor-A-repeated-corrections-two-ctrl-z' ($s -and $open1 -and $fix1 -and $cl1 -and $open2 -and $fix2 -and $cl2 -and $u1 -and $u2) ("setup=$s card1=$open1 fix1=$fix1 closed1_900=$cl1 card2=$open2 fix2=$fix2 closed2_900=$cl2 undo1=$u1 undo2=$u2 final=[$(ReadEd 'Editor A')]")
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 1200)

  # R-B: two correction cycles in Editor B, each followed by one real Ctrl+Z back to the base text.
  $cycleOk = $true; $detail = ''
  for ($c = 1; $c -le 2; $c++) {
    $sb = SetEd 'Editor B' $BASE_B
    $ob = HoverEditorRobust 'Editor B' 4200
    $fb = $false; $cb = $false; $ub = $false
    if ($sb -and $ob) {
      [void](ClickCardAction 'Fix')
      $fb = WaitText 'Editor B' $FIX_B 9000
      $cb = WaitClosed 900
      if ($fb) {
        Start-Sleep -Milliseconds 260
        [Ui]::Combo(0x11, 0x5A)
        $ub = WaitText 'Editor B' $BASE_B 4000
      }
    }
    $okc = $sb -and $ob -and $fb -and $cb -and $ub
    if (-not $okc) { $cycleOk = $false }
    $detail += " cycle$c(setup=$sb card=$ob fix=$fb closed900=$cb undo=$ub final=[$(ReadEd 'Editor B')])"
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 1200)
  }
  Record 'K-Editor-B-repeated-correction-cycles-single-ctrl-z' $cycleOk ("cycles=2" + $detail)

  Say ("KEYBOARD-UNDO SUMMARY pass=$($script:pass) fail=$($script:fail)")
} catch { Say ("KEYBOARD-UNDO ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
