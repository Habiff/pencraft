$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\ku-probe.log'
try {
  $run = [int](Get-Content 'C:\PencraftTest\ku-run.txt')
  Say ("KU run=$run begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $appExe = "$env:LOCALAPPDATA\Programs\Pencraft\Pencraft.exe"
  Get-Process Pencraft,pencraft-uia -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 2400
  Start-Process -FilePath $appExe | Out-Null
  Start-Sleep -Milliseconds 12000
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 6000
  if ($null -eq $w) { Say ("KU run=$run result=FAIL detail=fixture-not-found"); State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  Start-Sleep -Milliseconds 500
  $rb = Get-EditorRect 'Editor B'
  if ($null -eq $rb) { Say ("KU run=$run result=FAIL detail=editor-rect-missing"); State 'DONE'; return }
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
} catch { Say ('KU ERROR ' + $_.Exception.Message) }
State 'DONE'
