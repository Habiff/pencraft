// Pencraft extension popup: status + bridge token settings.

const $ = (id) => document.getElementById(id)

async function refresh() {
  try {
    const status = await chrome.runtime.sendMessage({ type: 'status' })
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

void init()
