$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\late-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
function CardRect20 { return [B17W32]::RectOf('Pencraft suggestion') }
function CardOpen20 { return ((CardRect20) -ne '') }
function WaitEd20([string]$name, [string]$expect, [int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { $t = ReadEd $name; if ($t -eq $expect) { return $true }; Start-Sleep -Milliseconds 60 }
  return $false
}
function WaitClosed20([int]$ms) {
  $deadline = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $deadline) { if (-not (CardOpen20)) { return $true }; Start-Sleep -Milliseconds 50 }
  return $false
}
function ClickCard20([string]$action) {
  $r = CardRect20; if ($r -eq '') { return $false }
  $p = $r.Split(','); $q = $p[2].Split('x')
  $ox = 58; if ($action -eq 'Fix') { $ox = 173 }
  $x = [int]$p[0] + $ox; $y = [int]$p[1] + 168
  [Ui]::MoveAbs($x, $y); Start-Sleep -Milliseconds 240
  [Ui]::Click($x, $y)
  return $true
}
function InvokeCard20([string]$prefix, [bool]$moveToButton) {
  $h = [B17W32]::ByTitle('Pencraft suggestion')
  if ($h -eq [IntPtr]::Zero) { return 'no-card' }
  if ($moveToButton) {
    $r = CardRect20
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
$script:pass = 0; $script:fail = 0
try {
  Say ("LATE artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("LATE begin " + (Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff'))
  $script:fh = [IntPtr](Find-NamedWindow 'Pencraft Editor Fixture' 4000).Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $name = 'Editor A'; $base = $BASE_A; $accept = $ACC_A; $fix = $FIX_A
  for ($i = 1; $i -le 24; $i++) {
    $action = 'Accept'; $activation = 'mouse'
    if ($i % 4 -eq 2) { $action = 'Fix'; $activation = 'uia' }
    elseif ($i % 4 -eq 3) { $action = 'Accept'; $activation = 'uia' }
    elseif ($i % 4 -eq 0) { $action = 'Fix'; $activation = 'mouse' }
    $prefix = if ($action -eq 'Accept') { 'Accept' } else { 'Fix sentence' }
    $expect = if ($action -eq 'Accept') { $accept } else { $fix }
    $setup = SetEd $name $base
    if (-not $setup) { Say ("LATE i=$i FAIL setup"); $script:fail++; continue }
    $open = HoverEditor $name 4200
    if (-not $open) { Say ("LATE i=$i FAIL card-not-open"); $script:fail++; [void](SetEd $name $base); continue }
    $tClick = [Diagnostics.Stopwatch]::StartNew()
    if ($activation -eq 'mouse') { [void](ClickCard20 $action) } else { $inv = InvokeCard20 $prefix ($i % 2 -eq 0) }
    $exact = WaitEd20 $name $expect 9000
    $tExact = $tClick.ElapsedMilliseconds
    $closed900 = WaitClosed20 900
    $tAfter900 = $tClick.ElapsedMilliseconds
    # if late, measure when it actually closes
    $lateMs = -1
    if (-not $closed900) {
      $sw2 = [Diagnostics.Stopwatch]::StartNew()
      for ($k=0; $k -lt 200; $k++) { if (-not (CardOpen20)) { $lateMs = $sw2.ElapsedMilliseconds; break }; Start-Sleep -Milliseconds 25 }
    }
    $cardNow = CardRect20
    $ok = $exact -and $closed900
    if ($ok) { $script:pass++ } else { $script:fail++ }
    Say ("LATE i=$i action=$action act=$activation exact=$exact exactMs=$tExact closed900=$closed900 after900Ms=$tAfter900 lateCloseMs=$lateMs cardNow=[$cardNow] result=" + $(if($ok){'PASS'}else{'FAIL'}))
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 250
    [void](WaitClosed20 1500)
    [void](SetEd $name $base)
    Start-Sleep -Milliseconds 100
  }
  Say ("LATE SUMMARY pass=$($script:pass) fail=$($script:fail)")
  [void](SetEd 'Editor A' $BASE_A)
  [void](SetEd 'Editor B' $BASE_B)
} catch { Say ("LATE ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
