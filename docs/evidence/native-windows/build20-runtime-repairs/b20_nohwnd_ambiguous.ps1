$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$LogDir = 'C:\PencraftTest\logs\b20'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b20\nohwnd-ambiguous-b20.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b20\runner-nohwnd-ambiguous-b20.log -Append
function TraceUiaPath { return (Join-Path $env:APPDATA 'Pencraft\trace-uia.log') }
function TraceCount { $p = TraceUiaPath; if (-not (Test-Path $p)) { return 0 }; return @(Get-Content $p -ErrorAction SilentlyContinue).Count }
function TraceSince([int]$from) {
  $p = TraceUiaPath
  if (-not (Test-Path $p)) { return @() }
  $all = @(Get-Content $p -ErrorAction SilentlyContinue)
  if ($all.Count -le $from) { return @() }
  return $all[$from..($all.Count - 1)]
}
function RestartPencraft([bool]$emptyRid) {
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 1800
  $d = "$env:APPDATA\Pencraft"
  foreach ($f in @('trace.log', 'trace-uia.log')) {
    $p = Join-Path $d $f
    if (Test-Path $p) { Move-Item $p ($p + '.pre-norid') -Force }
  }
  if ($emptyRid) { $env:PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID = '1' } else { Remove-Item Env:PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID -ErrorAction SilentlyContinue }
  $env:PENCRAFT_TRACE = '1'
  Start-Process "$app\Pencraft.exe" | Out-Null
  Start-Sleep -Seconds 14
}
function WaitTitleH([string]$title, [int]$ms) {
  $d = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $d) { $h = [B17W32]::ByTitle($title); if ($h -ne [IntPtr]::Zero) { return $h }; Start-Sleep -Milliseconds 200 }
  return [B17W32]::ByTitle($title)
}
function GetEdits([IntPtr]$h) {
  $win = [System.Windows.Automation.AutomationElement]::FromHandle($h)
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  return $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
function ReadWpfName([string]$nm) {
  try {
    $h = [B17W32]::ByTitle('Pencraft NoRid Fixture')
    if ($h -eq [IntPtr]::Zero) { return '<no-window>' }
    foreach ($el in (GetEdits $h)) {
      if ($el.Current.Name -eq $nm) {
        return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
      }
    }
    return '<no-element>'
  } catch { return ('<fail ' + $_.Exception.Message + '>') }
}
function WaitWpfName([string]$nm, [string]$expect, [int]$ms) {
  $d = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $d) { $t = ReadWpfName $nm; if ($t -eq $expect) { return $t }; Start-Sleep -Milliseconds 150 }
  return (ReadWpfName $nm)
}
function KillNoRid {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'norid_fixture\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 700
}
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
$BASE = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$ACC = 'The quick brown fox jump over the lazy dog. Then teh cat sleep.'
try {
  Say ("NORID artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("NORID begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  KillNoRid
  RestartPencraft $true
  Say ("NORID procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + " uiaProcs=" + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)

  # ---------------- Two same-type no-HWND controls without RuntimeId ----------------
  Start-Process powershell.exe -ArgumentList '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', 'C:\PencraftTest\b20\norid_fixture.ps1', '-Mode', 'two' | Out-Null
  $h2 = WaitTitleH 'Pencraft NoRid Fixture' 30000
  if ($h2 -eq [IntPtr]::Zero) { Record 'N1-nohwnd-ambiguous-fail-closed' $false 'detail=fixture-not-found' } else {
    Start-Sleep -Milliseconds 1800
    $els = GetEdits $h2
    $names = @(); $hwnds = @(); $rids = @()
    foreach ($el in $els) {
      $ct = $el.Current
      $names += $ct.Name; $hwnds += $ct.NativeWindowHandle
      try { $rids += ($el.GetRuntimeId() -join '.') } catch { $rids += 'ERR' }
    }
    Say ("NORID two count=" + $els.Count + " names=[" + ($names -join ',') + "] hwnds=[" + ($hwnds -join ',') + "] providerRids=[" + ($rids -join ',') + "]")
    $mark1 = TraceCount
    $r1 = $els[0].Current.BoundingRectangle
    [Ui]::Click([int]($r1.X + 80), [int]($r1.Y + 16))
    Start-Sleep -Milliseconds 2600
    $lines1 = TraceSince $mark1
    $amb1 = @($lines1 | Where-Object { $_ -match 'no-hwnd ambiguous .*type=Edit candidates=2' }).Count
    $set1 = @($lines1 | Where-Object { $_ -match ('set-active hwnd=' + $h2.ToInt64() + ' ') }).Count
    $mark2 = TraceCount
    $r2 = $els[1].Current.BoundingRectangle
    [Ui]::Click([int]($r2.X + 80), [int]($r2.Y + 16))
    Start-Sleep -Milliseconds 2000
    $lines2 = TraceSince $mark2
    $amb2 = @($lines2 | Where-Object { $_ -match 'no-hwnd ambiguous .*type=Edit candidates=2' }).Count
    $set2 = @($lines2 | Where-Object { $_ -match ('set-active hwnd=' + $h2.ToInt64() + ' ') }).Count
    # Hover the first word of both controls: no card may appear without a tracked field.
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350
    [Ui]::MoveAbs([int]($r1.X + 14), [int]($r1.Y + 14)); Start-Sleep -Milliseconds 1400
    $cardA = CardOpen
    [Ui]::MoveAbs([int]($r2.X + 14), [int]($r2.Y + 14)); Start-Sleep -Milliseconds 1400
    $cardB = CardOpen
    $sideAlive = @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count
    $ambLine = ''
    $a = @($lines1 | Where-Object { $_ -match 'no-hwnd ambiguous' })
    if ($a.Count -gt 0) { $ambLine = $a[0].Trim() }
    $ok1 = ($els.Count -eq 2) -and ($hwnds[0] -eq 0) -and ($hwnds[1] -eq 0) -and ($amb1 -ge 1) -and ($amb2 -ge 1) -and ($set1 -eq 0) -and ($set2 -eq 0) -and (-not $cardA) -and (-not $cardB) -and ($sideAlive -eq 1)
    Record 'N1-nohwnd-ambiguous-fail-closed' $ok1 ("count=" + $els.Count + " hwnds=[" + ($hwnds -join ',') + "] amb1=$amb1 amb2=$amb2 setActive1=$set1 setActive2=$set2 cardA=$cardA cardB=$cardB sidecarProcs=$sideAlive line=[$ambLine]")
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
    KillNoRid
  }

  # ---------------- One no-HWND control without RuntimeId still works ----------------
  Start-Process powershell.exe -ArgumentList '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', 'C:\PencraftTest\b20\norid_fixture.ps1', '-Mode', 'one' | Out-Null
  $h1 = WaitTitleH 'Pencraft NoRid Fixture' 30000
  if ($h1 -eq [IntPtr]::Zero) { Record 'N2-nohwnd-single-runtimeid-fallback-works' $false 'detail=fixture-not-found' } else {
    Start-Sleep -Milliseconds 1800
    $els1 = GetEdits $h1
    $r = $els1[0].Current.BoundingRectangle
    $mark3 = TraceCount
    [Ui]::Click([int]($r.X + 80), [int]($r.Y + 16))
    Start-Sleep -Milliseconds 4500
    $lines3 = TraceSince $mark3
    $amb3 = @($lines3 | Where-Object { $_ -match 'no-hwnd ambiguous' }).Count
    $set3 = @($lines3 | Where-Object { $_ -match ('set-active hwnd=' + $h1.ToInt64() + ' ') }).Count
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 350; [void](WaitClosed 1200)
    $hx = [int]($r.X + 14); $hy = [int]($r.Y + 14)
    [Ui]::MoveAbs($hx, $hy)
    $openW = WaitCard 4200
    if (-not $openW) {
      for ($oy = 8; $oy -le 28 -and -not $openW; $oy += 5) {
        for ($ox = 8; $ox -le 100 -and -not $openW; $ox += 6) {
          [Ui]::MoveAbs([int]($r.X + $ox), [int]($r.Y + $oy))
          if (WaitCard 900) { $openW = $true; $hx = [int]($r.X + $ox); $hy = [int]($r.Y + $oy) }
        }
      }
    }
    $exact = $false; $closed = $false; $undo = $false; $textAfter = ''
    if ($openW) {
      [void](ClickCardAction 'Accept')
      $t = WaitWpfName 'NoRid Single' $ACC 9000
      $closed = WaitClosed 4000
      Start-Sleep -Milliseconds 540; [Ui]::Combo(0x11, 0x5A)
      $u = WaitWpfName 'NoRid Single' $BASE 4000
      $exact = ($t -eq $ACC); $undo = ($u -eq $BASE); $textAfter = ReadWpfName 'NoRid Single'
    }
    $ok2 = ($set3 -ge 1) -and ($amb3 -eq 0) -and $openW -and $exact -and $closed -and $undo
    Record 'N2-nohwnd-single-runtimeid-fallback-works' $ok2 ("count=" + $els1.Count + " setActive=$set3 ambiguous=$amb3 hover=$hx,$hy cardOpen=$openW exact=$exact closed=$closed undo=$undo text=[$textAfter]")
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300
    KillNoRid
  }
  RestartPencraft $false
  Say ("NORID SUMMARY pass=$($script:pass) fail=$($script:fail)")
} catch { Say ("NORID ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
Remove-Item Env:PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID -ErrorAction SilentlyContinue
State 'DONE'
Stop-Transcript
