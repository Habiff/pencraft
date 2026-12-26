$ErrorActionPreference = 'Continue'
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\logs\b17stress\wrapper.log -ErrorAction SilentlyContinue
try {
  & C:\PencraftTest\b17stress\current.ps1 *> C:\PencraftTest\logs\b17stress\wrapper.log
} catch {
  Add-Content -Path C:\PencraftTest\logs\b17stress\wrapper.log -Value ('WRAPPER_ERROR ' + $_.Exception.Message)
}
[IO.File]::WriteAllText('C:\PencraftTest\state.txt','DONE')
