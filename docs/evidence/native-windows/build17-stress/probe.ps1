$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$script:LogFile = 'C:\PencraftTest\logs\b17stress\probe.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Say ('PROBE begin ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
Say ('PROBE boot=' + (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o') + ' session=' + (Get-Process -Id $PID).SessionId)
$w = Find-NamedWindow 'Pencraft Editor Fixture' 3000
Say ('PROBE fixture=' + [bool]$w + ' appProcs=' + @(Get-Process Pencraft -ErrorAction SilentlyContinue).Count + ' sidecar=' + @(Get-Process pencraft-uia -ErrorAction SilentlyContinue).Count)
if ($null -ne $w) {
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  $r = Get-EditorRect 'Editor A'
  $rb = Get-EditorRect 'Editor B'
  Say ('PROBE fixtureHwnd=' + $script:fh.ToInt64() + ' editorA=' + ($r -join ',') + ' editorB=' + ($rb -join ',') + ' windows=' + (Describe-Windows))
}
