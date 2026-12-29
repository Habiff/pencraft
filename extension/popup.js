// Pencraft extension popup: status + bridge token settings.

const $ = (id) => document.getElementById(id)
let latestStatus = null
let offSitesNow = []

function diagnosticsText() {
  const status = latestStatus || {}
  const version = chrome.runtime.getManifest().version
  return [
    `Pencraft browser extension ${version}`,
    `Status: ${status.connected ? 'connected' : status.enabled === false ? 'turned off' : 'not connected'}`,
    `Bridge port: ${status.port || 47631}`,
    `Auto-connect: ${status.enabled === false ? 'off' : 'on'}`,
    `Tone indicator: ${status.showTone === false ? 'off' : 'on'}`,
    `Last error: ${status.lastError || 'none'}`,
    `Turned off on: ${offSitesNow.length ? offSitesNow.join(', ') : 'none'}`,
    'The bridge token is not included in this report.',
  ].join('\n')
}

async function refresh() {
  try {
    const status = await chrome.runtime.sendMessage({ type: 'status' })
    latestStatus = status || null
    const dot = $('dot')
    dot.className = 'dot'
    if (status && status.connected) {
      dot.classList.add('on')
      $('statusText').textContent = `Connected to Pencraft on port ${status.port}`
    } else if (status && !status.enabled) {
      dot.classList.add('off')
      $('statusText').textContent = 'Turned off. Enable and save to connect.'
    } else {
      dot.classList.add('off')
      $('statusText').textContent = status && status.lastError ? status.lastError : 'Not connected. Is Pencraft open?'
    }
  } catch {
    $('statusText').textContent = 'Could not read the extension status.'
  }
}

async function init() {
  try {
    $('version').textContent = chrome.runtime.getManifest().version
  } catch {
    // Keep the subtitle without a version.
  }
  try {
    const status = await chrome.runtime.sendMessage({ type: 'status' })
    if (status) {
      $('port').value = String(status.port || 47631)
      $('enabled').checked = status.enabled !== false
      $('showTone').checked = status.showTone !== false
      if (status.token) $('token').value = status.token
    }
  } catch {
    // Defaults stay.
  }
  await refresh()
  setInterval(refresh, 2500)
}

$('diagnostics').addEventListener('click', async () => {
  const message = $('message')
  try {
    await navigator.clipboard.writeText(diagnosticsText())
    message.className = 'message'
    message.textContent = 'Diagnostics copied. The bridge token is not included.'
  } catch {
    message.className = 'message err'
    message.textContent = 'Could not copy diagnostics from this browser.'
  }
})

$('save').addEventListener('click', async () => {
  const token = $('token').value.trim()
  const port = Number($('port').value)
  const enabled = $('enabled').checked
  const showTone = $('showTone').checked
  const message = $('message')
  message.className = 'message'
  if (enabled && !token) {
    message.className = 'message err'
    message.textContent = 'Paste the bridge token from Pencraft Settings first.'
    return
  }
  try {
    await chrome.runtime.sendMessage({ type: 'config', token, port: Number.isFinite(port) ? port : 47631, enabled, showTone })
    message.textContent = 'Saved. Connecting…'
    setTimeout(() => void refresh(), 500)
  } catch (error) {
    message.className = 'message err'
    message.textContent = error instanceof Error ? error.message : 'Could not save.'
  }
})

function renderOffSites(list) {
  offSitesNow = Array.isArray(list) ? list.slice() : []
  const box = $('offSites')
  const ul = $('offList')
  ul.textContent = ''
  box.hidden = list.length === 0
  for (const site of list) {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = site
    const on = document.createElement('button')
    on.type = 'button'
    on.textContent = 'Turn on'
    on.addEventListener('click', () => {
      chrome.storage.local.get(['pcOffSites'], (data) => {
        const next = (Array.isArray(data.pcOffSites) ? data.pcOffSites : []).filter((item) => item !== site)
        chrome.storage.local.set({ pcOffSites: next }, () => renderOffSites(next))
      })
    })
    li.append(name, on)
    ul.append(li)
  }
}

chrome.storage.local.get(['pcOffSites'], (data) => renderOffSites(Array.isArray(data.pcOffSites) ? data.pcOffSites : []))

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.pcOffSites) {
    renderOffSites(Array.isArray(changes.pcOffSites.newValue) ? changes.pcOffSites.newValue : [])
  }
})

void init()
