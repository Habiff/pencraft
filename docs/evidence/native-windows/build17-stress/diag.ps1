$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\diag.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
try {
  Say ('DIAG begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'DIAG result=FAIL detail=fixture-not-found'; State 'DONE'; return }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  $ra = Get-EditorRect 'Editor A'; $rb = Get-EditorRect 'Editor B'
  Say ("DIAG fixture=$($w.Current.BoundingRectangle.X),$($w.Current.BoundingRectangle.Y),$($w.Current.BoundingRectangle.Width)x$($w.Current.BoundingRectangle.Height) A=$($ra -join ',') B=$($rb -join ',')")
  Focus-Window $script:fh | Out-Null
  $setup = SetEd 'Editor A' $BASE_A
  Say ("DIAG setup=$setup text=[$(ReadEd 'Editor A')] card=[$(CardRect)] underline=[$([B17W32]::RectOf('Pencraft underlines'))] fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh)")
  for ($i = 1; $i -le 8; $i++) {
    [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 220
    if ($i -le 4) { $x = 88; $y = 137 } else { $x = 88; $y = 373 }
    [Ui]::MoveAbs($x, $y)
    $opened = $false
    for ($t=0; $t -lt 30; $t++) { if (CardOpen) { $opened = $true; break }; Start-Sleep -Milliseconds 160 }
    $pt = New-Object Ui+POINT
    [void][Ui]::GetCursorPos([ref]$pt)
    $at = [B17W32]::AtPoint($x, $y)
    Say ("DIAG i=$i target=$x,$y cursor=$($pt.X),$($pt.Y) opened=$opened card=[$(CardRect)] underline=[$([B17W32]::RectOf('Pencraft underlines'))] at=$at fg=$([B17W32]::GetForegroundWindow()) fh=$($script:fh) procs=$(@(Get-Process Pencraft -ErrorAction SilentlyContinue).Count) sidecar=$(@(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)")
    Start-Sleep -Milliseconds 700
    if (CardOpen) { [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 300; [void](WaitClosed 2000); Start-Sleep -Milliseconds 300 }
  }
  # Click Editor B and focus it, then hover B first word
  [Ui]::Click([int]($rb[0] + 250), [int]($rb[1] + 22)); Start-Sleep -Milliseconds 800
  $setupB = SetEd 'Editor B' $BASE_B
  Say ("DIAG setupB=$setupB textB=[$(ReadEd 'Editor B')] card=[$(CardRect)] underline=[$([B17W32]::RectOf('Pencraft underlines'))]")
  [Ui]::MoveAbs(500, 500); Start-Sleep -Milliseconds 220
  [Ui]::MoveAbs(88, 373); Start-Sleep -Milliseconds 1400
  Say ("DIAG B target=88,373 opened=$(CardOpen) card=[$(CardRect)] underline=[$([B17W32]::RectOf('Pencraft underlines'))] at=$([B17W32]::AtPoint(88,373))")
} catch { Say ('DIAG ERROR ' + $_.Exception.Message) }
State 'DONE'
