$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b19\keyboard-settle-r4.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
try {
  Say ("KEYBOARD artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("KEYBOARD begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'KEYBOARD result=FAIL detail=fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null

  # Explicit keyboard typing then Ctrl+Z undo in Editor B.
  $clear = SetEd 'Editor B' ''
  [Ui]::TypeText('keyboard undo test')
  $typed = ''
  for ($w = 0; $w -lt 100; $w++) { Start-Sleep -Milliseconds 250; $typed = ReadEd 'Editor B'; if ($typed -eq 'keyboard undo test') { break } }
  Start-Sleep -Milliseconds 300; $typed = ReadEd 'Editor B'
  $typedExact = ($typed -eq 'keyboard undo test')
  $undoSteps = 0; $undoOk = $false
  for ($u = 1; $u -le 8; $u++) {
    [Ui]::Combo(0x11, 0x5A); $undoSteps = $u; Start-Sleep -Milliseconds 450
    if ((ReadEd 'Editor B') -eq '') { $undoOk = $true; break }
  }
  Say ("KEYBOARD typing clearOk=$clear typedExact=$typedExact typed=[$typed] undoOk=$undoOk undoSteps=$undoSteps final=[" + (ReadEd 'Editor B') + "] result=" + $(if($clear -and $typedExact -and $undoOk){'PASS'}else{'FAIL'}))
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250

  # Card button activation attempt: overlay is focusable:false / WS_EX_NOACTIVATE by design.
  $setupOk = SetEd 'Editor A' $BASE_A
  if (-not $setupOk) { Say 'KEYBOARD card-activation result=FAIL detail=setup-failed'; State 'DONE'; return }
  if (-not (HoverEditor 'Editor A' 4200)) { Say 'KEYBOARD card-activation result=FAIL detail=card-not-open'; State 'DONE'; return }
  $cardH = [B17W32]::ByTitle('Pencraft suggestion')
  $style = [B17W32]::GetWindowLongPtr($cardH, -20).ToInt64()
  $noActivate = (($style -band 0x08000000) -ne 0)
  $fgBeforeH = [B17W32]::GetForegroundWindow()
  $btn = Find-CardButton 'Accept' 1000
  $btnFocus = $false; $focusErr = ''
  try {
    [void][Ui]::SetForegroundWindow($cardH); Start-Sleep -Milliseconds 300
    if ($null -ne $btn) { $btn.SetFocus(); Start-Sleep -Milliseconds 300; $btnFocus = [bool]$btn.Current.HasKeyboardFocus }
  } catch { $focusErr = $_.Exception.Message }
  $fgH = [B17W32]::GetForegroundWindow()
  $cardForeground = ($fgH -eq $cardH)
  $editorForeground = ($fgH -eq $script:fh)
  [Ui]::keybd_event(0x0D, 0x1C, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 90
  [Ui]::keybd_event(0x0D, 0x1C, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 1300
  $after = ReadEd 'Editor A'
  $cardAfter = CardOpen
  $activated = ($after -eq $ACC_A) -and (-not $cardAfter)
  if ($activated) {
    [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 700
    $undoAfter = (ReadEd 'Editor A') -eq $BASE_A
    Say ("KEYBOARD card-activation result=PASS detail=keyboard-enter-activated cardExStyle=$($style.ToString('X')) cardNoActivate=$noActivate buttonFocus=$btnFocus cardForeground=$cardForeground editorForeground=$editorForeground exact=True closed=True undo=$undoAfter text=[$after]")
  } else {
    Say ("KEYBOARD card-activation result=NOT_SUPPORTED detail=enter-did-not-activate cardExStyle=$($style.ToString('X')) cardNoActivate=$noActivate buttonFocus=$btnFocus cardForeground=$cardForeground editorForeground=$editorForeground exact=$($after -eq $ACC_A) closed=$(-not $cardAfter) cardOpen=$cardAfter text=[$after] focusErr=[$focusErr]")
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
  [void](WaitClosed 1200)
  [void](SetEd 'Editor A' $BASE_A)
  [void](SetEd 'Editor B' $BASE_B)
  Say ("KEYBOARD SUMMARY typing_result=" + $(if($clear -and $typedExact -and $undoOk){'PASS'}else{'FAIL'}) + " card_activation=" + $(if($activated){'PASS'}else{'NOT_SUPPORTED'}))
} catch { Say ("KEYBOARD ERROR " + $_.Exception.Message) }
State 'DONE'
