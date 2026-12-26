$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$LogDir = 'C:\PencraftTest\logs\b20'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b20\mixed112-b20.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
$script:pass = 0; $script:fail = 0; $script:hoverMiss = 0
$script:totAcceptMouse = 0; $script:totAcceptUia = 0; $script:totFixMouse = 0; $script:totFixUia = 0
function Run-EditorBlock([string]$name, [string]$base, [string]$accept, [string]$fix, [int]$count) {
  $blockPass = 0; $blockFail = 0
  $bAcceptMouse = 0; $bAcceptUia = 0; $bFixMouse = 0; $bFixUia = 0
  Say ("MIXED editor=$name begin count=$count")
  $setupOk = SetEd $name $base
  Say ("MIXED editor=$name setup text-exact=$setupOk actual=[" + (ReadEd $name) + "]")
  if (-not $setupOk) {
    $script:fail += 1
    Say ("MIXED editor=$name result=FAIL detail=setup-failed")
    return
  }
  for ($i = 1; $i -le $count; $i++) {
    $mod = $i % 4
    $action = 'Accept'; $activation = 'mouse'
    if ($mod -eq 1) { $action = 'Accept'; $activation = 'mouse' }
    elseif ($mod -eq 2) { $action = 'Fix'; $activation = 'uia' }
    elseif ($mod -eq 3) { $action = 'Accept'; $activation = 'uia' }
    else { $action = 'Fix'; $activation = 'mouse' }
    $prefix = if ($action -eq 'Accept') { 'Accept' } else { 'Fix sentence' }
    $expect = if ($action -eq 'Accept') { $accept } else { $fix }
    if (-not (HoverEditor $name 4200)) {
      $script:hoverMiss += 1; $script:fail += 1; $blockFail += 1
      Say ("MIXED editor=$name i=$i action=$action activation=$activation result=FAIL detail=card-not-open underline=$([B17W32]::RectOf('Pencraft underlines'))")
      [void](SetEd $name $base)
      Start-Sleep -Milliseconds 300
      continue
    }
    $inv = 'mouse'
    if ($activation -eq 'mouse') { [void](ClickCardAction $action) }
    else { $inv = InvokeCard $prefix ($i % 2 -eq 0) }
    $t = WaitEd $name $expect 9000
    $closed = WaitClosed 900
    $exact = ($t -eq $expect)
    $invOk = $true
    if ($activation -eq 'uia') { $invOk = ($inv -like ($prefix + '*')) }
    $undoOk = $false; $undoText = ''
    if ($exact) {
      Start-Sleep -Milliseconds 220
      $undoOk = UndoEd $name $base 3500
      $undoText = ReadEd $name
    } else { $undoText = ReadEd $name }
    $ok = $exact -and $closed -and $invOk -and $undoOk
    if ($ok) {
      $script:pass += 1; $blockPass += 1
      if ($action -eq 'Accept' -and $activation -eq 'mouse') { $bAcceptMouse += 1; $script:totAcceptMouse += 1 }
      elseif ($action -eq 'Accept' -and $activation -eq 'uia') { $bAcceptUia += 1; $script:totAcceptUia += 1 }
      elseif ($action -eq 'Fix' -and $activation -eq 'mouse') { $bFixMouse += 1; $script:totFixMouse += 1 }
      else { $bFixUia += 1; $script:totFixUia += 1 }
    } else {
      $script:fail += 1; $blockFail += 1
    }
    Say ("MIXED editor=$name i=$i action=$action activation=$activation invoked=[$inv] exact=$exact closed=$closed undo=$undoOk result=" + $(if($ok){'PASS'}else{'FAIL'}) + " target=[$prefix] text=[$t] undoText=[$undoText]")
    if (-not $ok) {
      Say ("MIXED-FAIL editor=$name i=$i card=[$([B17W32]::RectOf('Pencraft suggestion'))] underline=[$([B17W32]::RectOf('Pencraft underlines'))] at=[$([B17W32]::AtPoint(88,137))]")
      [void](SetEd $name $base)
    }
    Start-Sleep -Milliseconds 120
  }
  Say ("MIXED editor=$name SUMMARY actions=$count pass=$blockPass fail=$blockFail acceptMouse=$bAcceptMouse acceptUia=$bAcceptUia fixMouse=$bFixMouse fixUia=$bFixUia")
}
try {
  Say ("MIXED begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  Say ("MIXED boot=" + (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o') + " session=" + (Get-Process -Id $PID).SessionId)
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Say ("MIXED artifact asar=" + (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash + " uia=" + (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash)
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'MIXED result=FAIL detail=fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  Run-EditorBlock 'Editor A' $BASE_A $ACC_A $FIX_A 56
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
  Run-EditorBlock 'Editor B' $BASE_B $ACC_B $FIX_B 56
  Say ("MIXED SUMMARY actions=112 pass=$($script:pass) fail=$($script:fail) hoverMiss=$($script:hoverMiss) acceptMouse=$($script:totAcceptMouse) acceptUia=$($script:totAcceptUia) fixMouse=$($script:totFixMouse) fixUia=$($script:totFixUia)")
} catch { Say ("MIXED ERROR " + $_.Exception.Message) }
State 'DONE'
