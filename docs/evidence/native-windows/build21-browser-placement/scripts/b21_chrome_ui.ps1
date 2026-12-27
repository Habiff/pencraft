$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
. C:\PencraftTest\b17stress\b21_cdp.ps1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\chrome-ui-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-chrome-ui-b21.log -Append
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
function Tap-Key([int]$vk) {
  [Ui]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 45
  [Ui]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero)
}
function Send-Raw([int[]]$mods, [int]$vk) {
  foreach ($m in $mods) { [Ui]::keybd_event([byte]$m, 0, 0, [UIntPtr]::Zero) }
  Start-Sleep -Milliseconds 45
  [Ui]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 45
  [Ui]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 35
  [int[]]$rev = @($mods); [array]::Reverse($rev)
  foreach ($m in $rev) { [Ui]::keybd_event([byte]$m, 0, 2, [UIntPtr]::Zero) }
}
function Shot([string]$name) {
  try {
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $path = Join-Path $LogDir $name
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    return $path
  } catch { Say ("SHOT-ERROR " + $_.Exception.Message); return '' }
}
function NativeOverlays {
  $parts = @()
  foreach ($t in @('Pencraft suggestion', 'Pencraft underlines', 'Pencraft status', 'Pencraft writer')) {
    $r = [B17W32]::RectOf($t); if ($r -ne '') { $parts += ($t + '=' + $r) }
  }
  return ($parts -join ';')
}
function TraceCounts {
  $u = 0; $m = 0
  $pu = Join-Path $env:APPDATA 'Pencraft\trace-uia.log'
  $pm = Join-Path $env:APPDATA 'Pencraft\trace.log'
  if (Test-Path $pu) { $u = @(Select-String -Path $pu -Pattern 'browser-excluded' -ErrorAction SilentlyContinue).Count }
  if (Test-Path $pm) { $m = @(Select-String -Path $pm -Pattern 'browser-excluded' -ErrorAction SilentlyContinue).Count }
  return @($u, $m)
}
$script:STATE_JS = @'
(() => {
  const sh = document.querySelector('#pencraft-extension-root')?.shadowRoot;
  const r = (sel) => { const el = sh?.querySelector(sel) || document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const w = sh?.querySelector('.bwrap');
  const tile = sh?.querySelector('.btile');
  return JSON.stringify({ hosts: document.querySelectorAll('#pencraft-extension-root').length, wraps: sh ? sh.querySelectorAll('.bwrap').length : 0, tiles: sh ? sh.querySelectorAll('.btile').length : 0, count: sh?.querySelector('.bcount')?.textContent || '', prompt: r('#prompt'), wrap: r('.bwrap'), cls: w ? w.className : '', dpr: devicePixelRatio, iw: innerWidth, ih: innerHeight, label: tile?.getAttribute('aria-label') || tile?.getAttribute('title') || '' });
})()
'@
function PageState([string]$match = 'chatgpt.html') {
  $ws = Cdp-PageWs $match
  if ($ws -eq '') { return $null }
  $raw = [string](Cdp-Eval $ws $script:STATE_JS)
  if ($raw -eq '') { return $null }
  try { return ($raw | ConvertFrom-Json) } catch { return $null }
}
function OutsidePrompt($j) {
  if ($null -eq $j -or $null -eq $j.prompt -or $null -eq $j.wrap) { return $false }
  return (($j.wrap.right -le $j.prompt.x) -or ($j.wrap.x -ge $j.prompt.right) -or ($j.wrap.bottom -le $j.prompt.y) -or ($j.wrap.y -ge $j.prompt.bottom))
}
function ClickPromptCdp([string]$match = 'chatgpt.html') {
  $ws = Cdp-PageWs $match; if ($ws -eq '') { return $false }
  $raw = [string](Cdp-Eval $ws $script:STATE_JS); if ($raw -eq '') { return $false }
  $j = $raw | ConvertFrom-Json
  if ($null -eq $j.prompt) { return $false }
  $x = [double]$j.prompt.x + [double]$j.prompt.w * 0.5
  $y = [double]$j.prompt.y + [double]$j.prompt.h * 0.5
  [void](Cdp-Call $ws 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $x; y = $y; button = 'left'; clickCount = 1 })
  [void](Cdp-Call $ws 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $x; y = $y; button = 'left'; clickCount = 1 })
  Start-Sleep -Milliseconds 250
  return $true
}
function SwState {
  $ws = Cdp-SwWs; if ($ws -eq '') { return '' }
  return [string](Cdp-Eval $ws 'JSON.stringify({connected: connected, socket: !!socket, ready: socket ? socket.readyState : -1, port: config.port, enabled: config.enabled})')
}
try {
  Say ("CHROME-UI begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $appDir = "$env:LOCALAPPDATA\Programs\Pencraft"
  Say ("CHROME-UI artifact uia=" + (Get-FileHash "$appDir\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$appDir\resources\app.asar" -Algorithm SHA256).Hash + " extContent=" + (Get-FileHash "$appDir\resources\extension\content.js" -Algorithm SHA256).Hash)
  $ch = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Sort-Object StartTime | Select-Object -First 1
  if ($null -eq $ch) { throw 'chrome window not found' }
  $script:chW = $ch.MainWindowHandle
  function FocusChrome {
    [void][Ui]::ShowWindow($script:chW, 9)
    for ($i = 0; $i -lt 6; $i++) { [void][Ui]::SetForegroundWindow($script:chW); Start-Sleep -Milliseconds 180; if ([B17W32]::GetForegroundWindow() -eq $script:chW) { break } }
    Start-Sleep -Milliseconds 500
  }
  FocusChrome
  [Ui]::MoveAbs(420, 320); Start-Sleep -Milliseconds 800
  $beA = TraceCounts
  $ov = NativeOverlays
  $ps = PageState
  Record 'VM-U1 Chrome focus excludes native overlays and keeps one extension badge' (($ov -eq '') -and ($ps.wraps -eq 1) -and ($ps.hosts -eq 1)) ("foreground=$([B17W32]::GetForegroundWindow().ToInt64()) chrome=$($script:chW.ToInt64()) overlays=[$ov] wraps=$($ps.wraps) hosts=$($ps.hosts) tiles=$($ps.tiles) traceUia=$($beA[0]) traceMain=$($beA[1])")

  # 1. Chrome address bar / omnibox: real Ctrl+L and typing; native UIA must ignore it.
  $beBefore = TraceCounts
  [Ui]::Combo(0x11, 0x4C); Start-Sleep -Milliseconds 650
  [Ui]::TypeText('Teh quick brown fox jump over the lazy dog'); Start-Sleep -Milliseconds 1100
  $shotOmni = Shot 'chrome-omnibox.png'
  $ov = NativeOverlays
  $beAfter = TraceCounts
  $beGrew = (($beAfter[0] + $beAfter[1]) -gt ($beBefore[0] + $beBefore[1]))
  Record 'VM-U2 Chrome address bar typing produces zero native overlays' (($ov -eq '') -and ($shotOmni -ne '') -and (Test-Path $shotOmni)) ("overlays=[$ov] screenshot=$shotOmni traceGrew=$beGrew traceUia=$($beAfter[0]) traceMain=$($beAfter[1])")
  Tap-Key 0x1B; Start-Sleep -Milliseconds 500

  # 2. New tab, navigate via address bar, switch tabs, close; native overlays stay hidden.
  $beBefore = TraceCounts
  [Ui]::Combo(0x11, 0x54); Start-Sleep -Milliseconds 900
  [Ui]::TypeText('http://10.0.2.2:8099/standard.html'); Start-Sleep -Milliseconds 250
  Tap-Key 0x0D; Start-Sleep -Milliseconds 2600
  $ov2 = NativeOverlays
  $targets = @(Cdp-RawList | Where-Object { $_.type -eq 'page' })
  $shotTab = Shot 'chrome-tab2.png'
  Record 'VM-U3 new tab and address-bar navigation stay excluded from native capture' (($ov2 -eq '') -and ($targets.Count -ge 2)) ("overlays=[$ov2] pageTargets=$($targets.Count) screenshot=$shotTab")
  Send-Raw @(0x11, 0x10) 0x09; Start-Sleep -Milliseconds 900
  $ovBack = NativeOverlays
  $psBack = PageState
  Record 'VM-U4 switching back to the fixture tab hides native overlays and keeps one badge' (($ovBack -eq '') -and ($psBack.wraps -eq 1) -and ($psBack.hosts -eq 1)) ("overlays=[$ovBack] wraps=$($psBack.wraps) hosts=$($psBack.hosts) tiles=$($psBack.tiles) count=$($psBack.count)")
  [Ui]::Combo(0x11, 0x09); Start-Sleep -Milliseconds 700
  $ovTab2 = NativeOverlays
  Record 'VM-U5 switching to a second tab keeps native overlays hidden' (($ovTab2 -eq '')) ("overlays=[$ovTab2]")
  [Ui]::Combo(0x11, 0x57); Start-Sleep -Milliseconds 900
  FocusChrome
  $beAfter = TraceCounts
  $ps = PageState
  Record 'VM-U6 closing second tab returns to one badge with native overlays hidden' (($ov -eq '') -and ($ps.wraps -eq 1) -and ($ps.hosts -eq 1)) ("overlays=[$(NativeOverlays)] wraps=$($ps.wraps) hosts=$($ps.hosts) traceUia=$($beAfter[0]) traceMain=$($beAfter[1])")

  # 3. New Chrome window, then close it; native overlays stay hidden for browser windows.
  [Ui]::Combo(0x11, 0x4E); Start-Sleep -Milliseconds 1400
  $ovW = NativeOverlays
  $shotWin = Shot 'chrome-new-window.png'
  Record 'VM-U7 second Chrome window stays excluded from native capture' (($ovW -eq '') -and ($shotWin -ne '')) ("overlays=[$ovW] screenshot=$shotWin")
  Send-Raw @(0x11, 0x10) 0x57; Start-Sleep -Milliseconds 1300
  FocusChrome
  $ps = PageState
  Record 'VM-U8 after closing second window Chrome keeps one badge and no native overlays' (($ps.wraps -eq 1) -and ($ps.hosts -eq 1) -and ((NativeOverlays) -eq '')) ("wraps=$($ps.wraps) hosts=$($ps.hosts) overlays=[$(NativeOverlays)]")

  # 4. Real browser zoom shortcuts (Ctrl+- twice, reset; Ctrl++ once, reset).
  [void](ClickPromptCdp)
  $zoomOk = $true; $zoomDetail = ''
  [Ui]::Combo(0x11, 0xBD); Start-Sleep -Milliseconds 250; [Ui]::Combo(0x11, 0xBD); Start-Sleep -Milliseconds 900
  $z1 = PageState
  $shotZoomOut = Shot 'chrome-zoom-out.png'
  $outZoomOut = ($null -ne $z1) -and ([double]$z1.dpr -lt 0.99) -and ($z1.wraps -eq 1) -and ($z1.hosts -eq 1) -and (OutsidePrompt $z1)
  if (-not $outZoomOut) { $zoomOk = $false }
  $zoomDetail += " zoomOutDpr=$($z1.dpr) iw=$($z1.iw) wraps=$($z1.wraps) outside=$(OutsidePrompt $z1) shot=$shotZoomOut"
  [Ui]::Combo(0x11, 0x30); Start-Sleep -Milliseconds 800
  $zr = PageState
  $zoomDetail += " reset1Dpr=$($zr.dpr)"
  [Ui]::Combo(0x11, 0xBB); Start-Sleep -Milliseconds 900
  $z2 = PageState
  $shotZoomIn = Shot 'chrome-zoom-in.png'
  $outZoomIn = ($null -ne $z2) -and ([double]$z2.dpr -gt 1.01) -and ($z2.wraps -eq 1) -and ($z2.hosts -eq 1) -and (OutsidePrompt $z2)
  if (-not $outZoomIn) { $zoomOk = $false }
  $zoomDetail += " zoomInDpr=$($z2.dpr) iw=$($z2.iw) wraps=$($z2.wraps) hosts=$($z2.hosts) outside=$(OutsidePrompt $z2) shot=$shotZoomIn"
  [Ui]::Combo(0x11, 0x30); Start-Sleep -Milliseconds 900
  $z0 = PageState
  $restored = ($null -ne $z0) -and ([double]$z0.dpr -gt 0.99) -and ([double]$z0.dpr -lt 1.01)
  if (-not $restored) { $zoomOk = $false }
  $zoomDetail += " reset2Dpr=$($z0.dpr)"
  Record 'VM-U9 real Chrome zoom changes DPR and keeps one outside badge' ($zoomOk) $zoomDetail.Trim()

  # 5. Extension disconnect and reconnect while Chrome owns web fields.
  $swBefore = SwState
  $swWs = Cdp-SwWs
  if ($swWs -eq '') { throw 'service worker target missing' }
  $cutJs = 'chrome.storage.local.get(["pctestOrigToken"], function(d){ if (!d.pctestOrigToken) { chrome.storage.local.set({pctestOrigToken: config.token, token: "invalid_b21_test_token"}, function(){ return "cut" }) } else { chrome.storage.local.set({token: "invalid_b21_test_token"}, function(){ return "cut" }) } })'
  [void](Cdp-Eval $swWs $cutJs)
  Start-Sleep -Milliseconds 2600
  $swOff = SwState
  [void](ClickPromptCdp)
  [Ui]::TypeText(' x'); Start-Sleep -Milliseconds 1200
  $ovOff = NativeOverlays
  $psOff = PageState
  $beOff = TraceCounts
  $offlineOk = ($swOff -match '"connected":false') -and ($ovOff -eq '') -and ($psOff.wraps -eq 1) -and ($psOff.hosts -eq 1) -and ($psOff.tiles -eq 1)
  Record 'VM-U10 extension disconnect leaves one badge and zero native takeover in Chrome' $offlineOk ("swBefore=$swBefore swOffline=$swOff overlays=[$ovOff] wraps=$($psOff.wraps) hosts=$($psOff.hosts) tiles=$($psOff.tiles) label=[$($psOff.label)] traceUia=$($beOff[0])")
  $restoreJs = 'chrome.storage.local.get(["pctestOrigToken"], function(d){ if (d.pctestOrigToken) { chrome.storage.local.set({token: d.pctestOrigToken}, function(){ chrome.storage.local.remove("pctestOrigToken") }) } })'
  [void](Cdp-Eval $swWs $restoreJs)
  $swOn = ''
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    $swOn = SwState
    if ($swOn -match '"connected":true') { break }
  }
  FocusChrome
  $pageWs11 = Cdp-PageWs 'chatgpt.html'
  $psBefore11 = PageState
  [void](Cdp-Eval $pageWs11 '(() => { const el = document.querySelector("#prompt"); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return "focused"; })()')
  Start-Sleep -Milliseconds 250
  [void](Cdp-Call $pageWs11 'Input.insertText' @{ text = ' Teh' })
  Start-Sleep -Milliseconds 2300
  $psOn = PageState
  $ovOn = NativeOverlays
  $resumed = ($null -ne $psOn) -and ($null -ne $psBefore11) -and ([int]$psOn.count -gt [int]$psBefore11.count)
  Record 'VM-U11 extension reconnects, checks resume and still one badge' (($swOn -match '"connected":true') -and $resumed -and ($psOn.wraps -eq 1) -and ($psOn.hosts -eq 1) -and ($ovOn -eq '')) ("swOnline=$swOn countBefore=$($psBefore11.count) countAfter=$($psOn.count) wraps=$($psOn.wraps) hosts=$($psOn.hosts) overlays=[$ovOn]")

  # 6. Chrome -> Notepad -> Chrome: native works in Notepad, hides again in Chrome.
  Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Set-Content -Path 'C:\PencraftTest\b21-note.txt' -Value '' -NoNewline -ErrorAction SilentlyContinue
  Start-Process notepad.exe -ArgumentList 'C:\PencraftTest\b21-note.txt' | Out-Null
  Start-Sleep -Seconds 2
  $np = $null
  for ($i = 0; $i -lt 30; $i++) { $np = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1; if ($null -ne $np) { break }; Start-Sleep -Milliseconds 400 }
  if ($null -eq $np) { Record 'VM-U12 Notepad native capture works while Chrome is excluded' $false 'detail=notepad-not-started' } else {
    [void][Ui]::ShowWindow($np.MainWindowHandle, 9); [void][Ui]::SetForegroundWindow($np.MainWindowHandle); Start-Sleep -Milliseconds 1200
    $winEl = [System.Windows.Automation.AutomationElement]::FromHandle($np.MainWindowHandle)
    $docCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
    $docEl = $winEl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $docCond)
    if ($null -eq $docEl) { Record 'VM-U12 Notepad native capture works while Chrome is excluded' $false 'detail=document-not-found' } else {
      $dr = $docEl.Current.BoundingRectangle
      [Ui]::Click([int]($dr.X + 80), [int]($dr.Y + 30)); Start-Sleep -Milliseconds 300
      [Ui]::Combo(0x11, 0x41); Start-Sleep -Milliseconds 150; [Ui]::Combo(0x11, 0x2E); Start-Sleep -Milliseconds 150
      [Ui]::TypeText('Teh quick brown fox jump over the lazy dog.'); Start-Sleep -Milliseconds 800
      $seen = $false; $nativeDetail = ''
      for ($i = 0; $i -lt 40; $i++) {
        $ovN = NativeOverlays
        if ($ovN -ne '') { $seen = $true; $nativeDetail = $ovN; break }
        Start-Sleep -Milliseconds 200
      }
      $shotNp = Shot 'chrome-notepad.png'
      Record 'VM-U12 Notepad native capture works while Chrome is excluded' $seen ("notepadOverlays=[$nativeDetail] screenshot=$shotNp")
      FocusChrome
      [Ui]::MoveAbs(420, 320); Start-Sleep -Milliseconds 1600
      $ovAfter = NativeOverlays
      $psAfter = PageState
      Record 'VM-U13 switching Notepad to Chrome hides every native overlay and keeps one badge' (($ovAfter -eq '') -and ($psAfter.wraps -eq 1) -and ($psAfter.hosts -eq 1)) ("overlaysAfter=[$ovAfter] wraps=$($psAfter.wraps) hosts=$($psAfter.hosts) tiles=$($psAfter.tiles)")
    }
  }
  Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

  $beEnd = TraceCounts
  Record 'VM-U14 browser-excluded evidence recorded in native traces' (($beEnd[0] + $beEnd[1]) -gt 0) ("traceUia=$($beEnd[0]) traceMain=$($beEnd[1])")
  Say ("CHROME-UI SUMMARY checks_passed=$($script:pass) checks_failed=$($script:fail)")
} catch { Say ("CHROME-UI ERROR " + $_.Exception.Message + " " + $_.ScriptStackTrace) }
State 'DONE'
Stop-Transcript
