# Minimal Chrome DevTools Protocol helpers for the build21 VM browser checks.
function Cdp-RawList {
  try {
    $content = (Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:9222/json/list' -TimeoutSec 4).Content
    return ($content | ConvertFrom-Json)
  } catch { return @() }
}
function Cdp-Find([string]$type, [string]$match = '') {
  $raw = Cdp-RawList
  foreach ($t in @($raw)) {
    if ($null -eq $t) { continue }
    if ($t.type -ne $type) { continue }
    if ($match -ne '' -and ([string]$t.url) -notlike ('*' + $match + '*')) { continue }
    return $t
  }
  return $null
}
function Cdp-PageWs([string]$match = '') {
  $p = Cdp-Find 'page' $match
  if ($null -eq $p) { return '' }
  return [string]$p.webSocketDebuggerUrl
}
function Cdp-SwInfo {
  $raw = Cdp-RawList
  $fallback = $null
  foreach ($t in @($raw)) {
    if ($null -eq $t) { continue }
    if ($t.type -ne 'service_worker' -or ([string]$t.url) -notlike 'chrome-extension://*') { continue }
    if ($null -eq $fallback) { $fallback = $t }
    $nm = [string](Cdp-Eval ([string]$t.webSocketDebuggerUrl) 'chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().name : ""')
    if ($nm -like '*Pencraft*') { return $t }
  }
  return $fallback
}
function Cdp-SwWs {
  $p = Cdp-SwInfo
  if ($null -eq $p) { return '' }
  return [string]$p.webSocketDebuggerUrl
}
function Cdp-Call([string]$wsUrl, [string]$method, [hashtable]$params = @{}) {
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ct = [Threading.CancellationToken]::None
  try {
    $ws.ConnectAsync([Uri]$wsUrl, $ct).GetAwaiter().GetResult()
    $id = 7
    $msg = @{ id = $id; method = $method; params = $params } | ConvertTo-Json -Depth 12 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
    $seg = [System.ArraySegment[byte]]::new([byte[]]$bytes)
    $ws.SendAsync($seg, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $ct).GetAwaiter().GetResult()
    $buf = New-Object byte[] 131072
    for ($k = 0; $k -lt 60; $k++) {
      $ms = New-Object IO.MemoryStream
      do {
        $rseg = [System.ArraySegment[byte]]::new([byte[]]$buf)
        $res = $ws.ReceiveAsync($rseg, $ct).GetAwaiter().GetResult()
        if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { break }
        $ms.Write($buf, 0, $res.Count)
      } while (-not $res.EndOfMessage)
      $txt = [Text.Encoding]::UTF8.GetString($ms.ToArray())
      $obj = $txt | ConvertFrom-Json
      if ($obj.id -eq $id) { return $obj }
    }
    return $null
  } catch {
    return @{ error = $_.Exception.Message }
  } finally {
    try { $ws.Dispose() } catch { }
  }
}
function Cdp-Eval([string]$wsUrl, [string]$expr) {
  $r = Cdp-Call $wsUrl 'Runtime.evaluate' @{ expression = $expr; awaitPromise = $true; returnByValue = $true }
  if ($null -eq $r) { return $null }
  if ($r.error) { return $null }
  if ($r.result -and $r.result.result -and ($r.result.result.PSObject.Properties.Name -contains 'value')) { return $r.result.result.value }
  return $null
}
