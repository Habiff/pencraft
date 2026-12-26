$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\kprobe.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
try {
  Say ('KPROBE begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'KPROBE result=FAIL fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  $c = SetEd 'Editor B' ''
  Say ("KPROBE clear=$c text=[$(ReadEd 'Editor B')] fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh)")
  $rb = Get-EditorRect 'Editor B'
  [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 300
  [Ui]::TypeText('keyboard undo test'); Start-Sleep -Milliseconds 1200
  Say ("KPROBE typed=[$(ReadEd 'Editor B')] fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh) card=[$(CardRect)]")
  for ($u = 1; $u -le 6; $u++) {
    [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 700
    Say ("KPROBE undo$u text=[$(ReadEd 'Editor B')] fg=$([B17W32]::GetForegroundWindow()) card=[$(CardRect)]")
  }
  [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 300
  [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 700
  Say ("KPROBE after-click-undo text=[$(ReadEd 'Editor B')] fg=$([B17W32]::GetForegroundWindow())")
  [Ui]::Combo(0x11, 0x5A); Start-Sleep -Milliseconds 700
  Say ("KPROBE after-click-undo2 text=[$(ReadEd 'Editor B')] fg=$([B17W32]::GetForegroundWindow())")
  [void](SetEd 'Editor A' $BASE_A); [void](SetEd 'Editor B' $BASE_B)
} catch { Say ('KPROBE ERROR ' + $_.Exception.Message) }
State 'DONE'
