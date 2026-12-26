$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\uia28.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0
try {
  Say ("STRESS begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'STRESS result=FAIL detail=fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $setupOk = SetEd 'Editor A' $BASE_A
  Say ("STRESS setup text-exact=$setupOk actual=[" + (ReadEd 'Editor A') + "]")
  if (-not $setupOk) { Say 'STRESS result=FAIL detail=setup-failed'; State 'DONE'; return }
  for ($i = 1; $i -le 24; $i++) {
    $action = if ($i % 2 -eq 1) { 'Accept' } else { 'Fix' }
    $prefix = if ($action -eq 'Accept') { 'Accept' } else { 'Fix sentence' }
    $expect = if ($action -eq 'Accept') { $ACC_A } else { $FIX_A }
    $mode = if ($i % 2 -eq 1) { 'underline' } else { 'cardButton' }
    if (-not (HoverEditor 'Editor A' 4200)) {
      $script:hoverMiss += 1; $script:fail += 1
      Say ("UIA i=$i mode=$mode action=$action result=FAIL detail=card-not-open underline=$([B17W32]::RectOf('Pencraft underlines'))")
      [void](SetEd 'Editor A' $BASE_A); continue
    }
    $inv = InvokeCard $prefix ($mode -eq 'cardButton')
    $t = WaitEd 'Editor A' $expect 9000
    $cl = WaitClosed 4000
    $exact = ($t -eq $expect)
    $invOk = ($inv -like ($prefix + '*'))
    $undo = $false
    if ($exact) { Start-Sleep -Milliseconds 540; $undo = UndoEd 'Editor A' $BASE_A 4000 }
    $ok = $exact -and $cl -and $invOk -and $undo
    if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
    Say ("UIA i=$i mode=$mode action=$action invoked=[$inv] result=" + $(if($ok){'PASS'}else{'FAIL'}) + " detail=text-exact=$exact closed=$cl undo=$undo text=[$t]")
    if (-not $ok) { [void](SetEd 'Editor A' $BASE_A) }
    Start-Sleep -Milliseconds 320
  }
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  for ($seq = 1; $seq -le 4; $seq++) {
    if ((ReadEd 'Editor A') -ne $BASE_A) { [void](SetEd 'Editor A' $BASE_A) }
    if (-not (HoverEditor 'Editor A' 4200)) {
      $script:hoverMiss += 1; $script:fail += 1
      Say "UIA seq=$seq result=FAIL detail=first-card-not-open"
      continue
    }
    $inv1 = InvokeCard 'Fix sentence' $true
    $t1 = WaitEd 'Editor A' $FIX_A 9000
    $cl1 = WaitClosed 4000
    if ($t1 -ne $FIX_A) {
      $script:fail += 1
      Say ("UIA seq=$seq result=FAIL detail=first-fix failed invoked=[$inv1] closed=$cl1 text=[$t1]")
      [void](SetEd 'Editor A' $BASE_A); continue
    }
    Start-Sleep -Milliseconds 650
    if (-not (HoverSecondA)) {
      $script:hoverMiss += 1; $script:fail += 1
      Say "UIA seq=$seq result=FAIL detail=second-card-not-open"
      [void](SetEd 'Editor A' $BASE_A); continue
    }
    if ($seq % 2 -eq 1) { $inv2 = InvokeCard 'Accept' $false }
    else { [void](ClickCardAction 'Accept'); $inv2 = 'mouse-Accept' }
    $t2 = WaitEd 'Editor A' $FIX2_A 9000
    $cl2 = WaitClosed 4000
    $u1 = UndoEd 'Editor A' $FIX_A 4000
    Start-Sleep -Milliseconds 300
    $u2 = UndoEd 'Editor A' $BASE_A 4000
    $invOk = ($inv1 -like 'Fix sentence*') -and (($inv2 -like 'Accept*') -or ($inv2 -eq 'mouse-Accept'))
    $ok = $invOk -and ($t1 -eq $FIX_A) -and $cl1 -and ($t2 -eq $FIX2_A) -and $cl2 -and $u1 -and $u2
    if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
    Say ("UIA seq=$seq result=" + $(if($ok){'PASS'}else{'FAIL'}) + " detail=fix-sentence+accept uia exact=$($t2 -eq $FIX2_A) closed1=$cl1 closed2=$cl2 undo1=$u1 undo2=$u2 inv1=[$inv1] inv2=[$inv2] text=[$t2]")
    if (-not $ok) { [void](SetEd 'Editor A' $BASE_A) }
    Start-Sleep -Milliseconds 320
  }
  Say ("STRESS SUMMARY pass=$($script:pass) fail=$($script:fail) hoverMiss=$($script:hoverMiss)")
} catch { Say ("STRESS ERROR " + $_.Exception.Message) }
State 'DONE'
