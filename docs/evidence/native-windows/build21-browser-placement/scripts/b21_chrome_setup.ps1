$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
. C:\PencraftTest\b17stress\b21_cdp.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\chrome-setup-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-chrome-setup-b21.log -Append
Add-Type -AssemblyName System.Net.Http
$CHROME = 'C:\PencraftTest\chrome\ct2\chrome-win64\chrome.exe'
$PROFILE = 'C:\PencraftTest\chrome\profile-b21'
try {
  Say ("CHROME-SETUP begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $app = "$env:LOCALAPPDATA\Programs\Pencraft"
  $uiaHash = (Get-FileHash "$app\resources\pencraft-uia.exe" -Algorithm SHA256).Hash
  $asarHash = (Get-FileHash "$app\resources\app.asar" -Algorithm SHA256).Hash
  $extDir = "$app\resources\extension"
  $extHash = (Get-FileHash "$extDir\content.js" -Algorithm SHA256).Hash
  Say ("CHROME-SETUP installed uia=$uiaHash asar=$asarHash extContent=$extHash extensionDirExists=$(Test-Path "$extDir\manifest.json")")
  if (-not (Test-Path "$extDir\manifest.json")) { throw 'installed extension directory missing' }
  if (-not (Test-Path "$app\Pencraft.exe")) { throw 'installed app missing' }
  Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  if (Test-Path $PROFILE) { Remove-Item $PROFILE -Recurse -Force -ErrorAction SilentlyContinue }
  # Make sure the installed app is running and the extension bridge is listening.
  if (@(Get-Process Pencraft -ErrorAction SilentlyContinue).Count -eq 0) {
    Start-Process "$app\Pencraft.exe" | Out-Null
    Start-Sleep -Seconds 6
  }
  $bridgePort = 0
  for ($i = 0; $i -lt 40; $i++) {
    $c = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -eq '127.0.0.1' -and $_.LocalPort -ge 47631 -and $_.LocalPort -le 47642 } | Select-Object -First 1
    if ($null -ne $c) { $bridgePort = [int]$c.LocalPort; break }
    Start-Sleep -Milliseconds 500
  }
  if ($bridgePort -eq 0) { throw 'extension bridge port not listening' }
  $settingsPath = "$env:APPDATA\Pencraft\settings.json"
  $settings = Get-Content $settingsPath -Raw | ConvertFrom-Json
  $token = [string]$settings.extensionToken
  if ($token.Length -lt 16) { throw 'extension token missing from settings' }
  Say ("CHROME-SETUP bridge port=$bridgePort tokenLoaded=True tokenLength=$($token.Length)")
  $args = @(
    '--remote-debugging-port=9222',
    '--remote-debugging-address=0.0.0.0',
    '--remote-allow-origins=*',
    "--user-data-dir=$PROFILE",
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble',
    '--disable-features=Translate,msEdgeTranslate',
    "--disable-extensions-except=$extDir",
    "--load-extension=$extDir",
    '--window-size=1024,720',
    '--window-position=0,0',
    'about:blank'
  )
  $p = Start-Process -FilePath $CHROME -ArgumentList $args -PassThru
  Say ("CHROME-SETUP launched pid=$($p.Id) chromeVersion=$((Get-Item $CHROME).VersionInfo.ProductVersion)")
  $swWs = ''
  for ($i = 0; $i -lt 60; $i++) {
    $cand = Cdp-SwInfo
    if ($null -ne $cand) {
      $nm = [string](Cdp-Eval ([string]$cand.webSocketDebuggerUrl) 'chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().name : ""')
      if ($nm -like '*Pencraft*') { $swWs = [string]$cand.webSocketDebuggerUrl; break }
    }
    Start-Sleep -Milliseconds 500
  }
  if ($swWs -eq '') { throw 'extension service worker target not found' }
  $pageWs = ''
  for ($i = 0; $i -lt 40; $i++) {
    $pageWs = Cdp-PageWs ''
    if ($pageWs -ne '') { break }
    Start-Sleep -Milliseconds 400
  }
  if ($pageWs -eq '') { throw 'fixture page target not found' }
  $swList = Cdp-SwInfo
  if ($null -eq $swList) { throw 'Pencraft extension service worker not found' }
  $extId = ([string]$swList.url -replace '^chrome-extension://([^/]+)/.*$', '$1')
  $portNum = [int]$bridgePort
  $js = 'chrome.storage.local.set({token:' + ($token | ConvertTo-Json) + ',port:' + $portNum + ',enabled:true,showTone:true}, () => "stored")'
  $setRes = Cdp-Eval $swWs $js
  Say ("CHROME-SETUP storageSet=$setRes extensionId=$extId")
  $conn = $false; $state = ''
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $state = [string](Cdp-Eval $swWs 'JSON.stringify({connected: connected, socket: !!socket, ready: socket ? socket.readyState : -1, port: config.port, enabled: config.enabled})')
    if ($state -match '"connected":true') { $conn = $true; break }
  }
  Say ("CHROME-SETUP connected=$conn state=$state")
  # Navigate to the fixture after the extension has the connected config.
  [void](Cdp-Call $pageWs 'Page.navigate' @{ url = 'http://10.0.2.2:8099/chatgpt.html' })
  Start-Sleep -Seconds 3
  $title = [string](Cdp-Eval $pageWs 'document.title + "|" + location.href + "|prompt=" + !!document.querySelector("#prompt")')
  Say ("CHROME-SETUP page title=$title")
  $win = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
  if ($null -ne $win) {
    [void][Ui]::ShowWindow($win.MainWindowHandle, 9)
    [void][Ui]::SetForegroundWindow($win.MainWindowHandle)
    Say ("CHROME-SETUP window hwnd=$($win.MainWindowHandle.ToInt64()) fg=$([B17W32]::GetForegroundWindow().ToInt64())")
  }
  Start-Sleep -Milliseconds 600
  Set-Content -Path 'C:\PencraftTest\b21-chrome-ready.txt' -Value ("ready=$conn ext=$extId port=$bridgePort") -Encoding ASCII
  Say ("CHROME-SETUP SUMMARY ready=$conn page=$title")
} catch { Say ("CHROME-SETUP ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
