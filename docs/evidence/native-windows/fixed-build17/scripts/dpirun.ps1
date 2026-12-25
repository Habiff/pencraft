$ErrorActionPreference = 'Continue'
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
$cmd = (Get-Content C:\PencraftTest\dpi-cmd.txt -ErrorAction SilentlyContinue | Select-Object -First 1)
if (-not $cmd) { $cmd = 'info' }
& C:\PencraftTest\dpiops.ps1 $cmd *> C:\PencraftTest\logs\dpi.log
[IO.File]::WriteAllText('C:\PencraftTest\state.txt','DONE')
