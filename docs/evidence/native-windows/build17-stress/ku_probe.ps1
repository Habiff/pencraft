$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\ku-probe.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
try {
  Say ('KU begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $appExe = "$env:LOCALAPPDATA\Programs\Pencraft\Pencraft.exe"
  for ($run = 1; $run -le 2; $run++) {
    Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*editor.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 1800
    Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\editor.ps1' | Out-Null
    $w = Find-NamedWindow 'Pencraft Editor Fixture' 9000
    Say ("KU run=$run fixtureBeforeApp=$([bool]$w)")
    if ($null -eq $w) { Say ("KU run=$run result=FAIL detail=fixture-not-found"); continue }
    if (-not (Test-Path $appExe)) { Say ("KU run=$run result=FAIL detail=app-missing"); continue }
    Start-Process -FilePath $appExe | Out-Null
    Start-Sleep -Milliseconds 11000
    $w = Find-NamedWindow 'Pencraft Editor Fixture' 5000
    if ($null -eq $w) { Say ("KU run=$run result=FAIL detail=fixture-lost-after-app"); continue }
    $script:fh = [IntPtr]$w.Current.NativeWindowHandle
    Focus-Window $script:fh | Out-Null
    Start-Sleep -Milliseconds 500
    $rb = Get-EditorRect 'Editor B'
    if ($null -eq $rb) { Say ("KU run=$run result=FAIL detail=editor-rect-missing"); continue }
    $initial = ReadEd 'Editor B'
    [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 350
    $text = 'keyboard undo test'
    foreach ($ch in $text.ToCharArray()) { [Ui]::TypeText([string]$ch); Start-Sleep -Milliseconds 130 }
    Start-Sleep -Milliseconds 1200
    $typed = ReadEd 'Editor B'
    Say ("KU run=$run initial=[$initial] typed=[$typed] typedExact=$($typed -eq $text) fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh) card=[$(CardRect)]")
    $steps = 0; $cleared = $false
    for ($u = 1; $u -le 5; $u++) {
      [Ui]::Combo(0x11, 0x5A); $steps = $u; Start-Sleep -Milliseconds 650
      $t = ReadEd 'Editor B'
      Say ("KU run=$run undo$u text=[$t] fg=$([B17W32]::GetForegroundWindow()) card=[$(CardRect)]")
      if ($t -eq '') { $cleared = $true; break }
    }
    Say ("KU run=$run SUMMARY typedExact=$($typed -eq $text) undoCleared=$cleared undoSteps=$steps result=" + $(if(($typed -eq $text) -and $cleared){'PASS'}else{'FAIL'}))
  }
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*editor.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 1800
  Start-Process powershell.exe -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','C:\PencraftTest\editor.ps1' | Out-Null
  Start-Sleep -Milliseconds 5000
  Start-Process -FilePath $appExe | Out-Null
  Start-Sleep -Milliseconds 12000
  Say ("KU final procs=" + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' sidecar=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count + ' fixture=' + [bool](Find-NamedWindow 'Pencraft Editor Fixture' 3000))
} catch { Say ('KU ERROR ' + $_.Exception.Message) }
State 'DONE'
