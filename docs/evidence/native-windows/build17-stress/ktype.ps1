$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\ktype.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
try {
  Say ('KTYPE begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 6000
  if ($null -eq $w) { Say 'KTYPE result=FAIL fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  Start-Sleep -Milliseconds 400
  Say ("KTYPE initialB=[$(ReadEd 'Editor B')] initialA=[$(ReadEd 'Editor A')]")
  $rb = Get-EditorRect 'Editor B'
  $typed = ''
  for ($try = 1; $try -le 3; $try++) {
    if ((ReadEd 'Editor B') -ne '') { for ($u = 1; $u -le 3; $u++) { [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 400 } }
    [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 350
    [Ui]::TypeText('keyboard undo '); Start-Sleep -Milliseconds 500; [Ui]::TypeText('test'); Start-Sleep -Milliseconds 1500
    $typed = ReadEd 'Editor B'
    if ($typed -eq 'keyboard undo test') { break }
  }
  Say ("KTYPE typedExact=$($typed -eq 'keyboard undo test') typed=[$typed] fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh) card=[$(CardRect)]")
  $steps = 0; $cleared = $false
  for ($u = 1; $u -le 4; $u++) {
    [Ui]::Combo(0x11, 0x5A); $steps = $u; Start-Sleep -Milliseconds 700
    $t = ReadEd 'Editor B'
    Say ("KTYPE undo$u text=[$t] fg=$([B17W32]::GetForegroundWindow())")
    if ($t -eq '') { $cleared = $true; break }
  }
  Say ("KTYPE SUMMARY typedExact=$($typed -eq 'keyboard undo test') undoCleared=$cleared undoSteps=$steps result=" + $(if(($typed -eq 'keyboard undo test') -and $cleared){'PASS'}else{'FAIL'}))
} catch { Say ('KTYPE ERROR ' + $_.Exception.Message) }
State 'DONE'
