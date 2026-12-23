// Pencraft browser extension content script.
// Adds live underlines, a corner badge and one-click fix cards to web inputs
// (textarea, text input and contenteditable) using a Shadow DOM overlay.
// Checks run in the local Pencraft desktop app through the extension bridge.
// No text leaves this PC except through the AI endpoint the user chose there.

(() => {
  'use strict'

  if (window.__pencraftContentLoaded) return
  window.__pencraftContentLoaded = true

  const MAX_CHARS = 20000
  const OFFLINE_DEBOUNCE = 280
  const IMMEDIATE_DEBOUNCE = 30
  const AI_DEBOUNCE = 1050
  const INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', ''])
  const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'SECTION', 'ARTICLE', 'UL', 'OL', 'TABLE', 'TBODY'])

  let bridgeConnected = false
  let active = null // { el, kind: 'input' | 'ce' }
  let issues = []
  let coreIssues = []
  let aiIssues = []
  let aiText = ''
  let aiPending = false
  let offlinePending = false
  let currentText = ''
  let dismissed = new Set()
  let reqSeq = 0
  let checkSeq = 0
  let offlineTimer = null
  let aiTimer = null
  let hideCardTimer = null
  let hoverIssueId = null
  let panelOpen = false
  let renderQueued = false
  let mirror = null
  const measured = new Map()
  const pending = new Map()
  let ui = null
  let host = null
  let underlay = null
  let layer = null

  /* ------------------------------ Styles ------------------------------ */

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .underlay, .layer { position: fixed; inset: 0; pointer-events: none; }
    .ul { position: fixed; height: 3px; border-radius: 3px; opacity: .92; pointer-events: none; box-shadow: 0 1px 0 rgba(255,255,255,.55); transition: height .1s ease, opacity .1s ease; }
    .ul.active { height: 4px; opacity: 1; }
    .ul.Spelling { background: #e04646; }
    .ul.Grammar { background: #d97706; }
    .ul.Clarity { background: #2563eb; }
    .ul.Style, .ul.Tone { background: #7c3aed; }
    .pill { position: fixed; width: 34px; height: 34px; border-radius: 50%; border: 1.5px solid rgba(17,20,19,.2); background: #fff; color: #111413; display: grid; place-items: center; pointer-events: auto; cursor: pointer; padding: 0; margin: 0; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 13px; font-weight: 800; line-height: 1; box-shadow: 0 2px 8px rgba(17,20,19,.2); transition: transform .12s ease; }
    .pill:hover { transform: scale(1.06); }
    .pill.has { border-color: #e04646; color: #9f1c1c; }
    .pill.grammar { border-color: #d97706; color: #92400e; }
    .pill.other { border-color: #2563eb; color: #1e40af; }
    .pill.clean { border-color: #17694f; color: #17694f; }
    .pill.checking { color: #17694f; }
    .spin { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(23,105,79,.22); border-top-color: #17694f; animation: pc-spin .8s linear infinite; }
    @keyframes pc-spin { to { transform: rotate(360deg); } }
    .card, .panel { pointer-events: auto; background: #fff; color: #111413; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12px; text-align: left; }
    .card { position: fixed; width: 320px; max-width: calc(100vw - 16px); border: 1px solid rgba(17,20,19,.17); border-radius: 13px; box-shadow: 0 8px 24px rgba(17,20,19,.2), 0 1px 3px rgba(17,20,19,.1); padding: 11px 13px 10px; }
    .panel { position: fixed; width: 330px; max-width: calc(100vw - 16px); max-height: 320px; display: flex; flex-direction: column; border: 1px solid rgba(17,20,19,.15); border-radius: 14px; box-shadow: 0 10px 30px rgba(17,20,19,.22); overflow: hidden; }
    .panel-head { display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid rgba(17,20,19,.1); font-size: 12.5px; font-weight: 800; flex-shrink: 0; }
    .panel-head .tag { margin-left: auto; font-size: 10.5px; font-weight: 700; color: #5b21b6; }
    .panel-head .x { margin-left: auto; border: 0; background: transparent; cursor: pointer; color: #5f6661; font-size: 16px; line-height: 1; padding: 2px 6px; border-radius: 6px; }
    .panel-head .tag + .x { margin-left: 4px; }
    .panel-head .x:hover { background: #f2f4f0; }
    .panel-body { overflow-y: auto; padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 7px; }
    .panel-body .row { border: 1px solid rgba(17,20,19,.1); border-radius: 10px; padding: 8px 9px; }
    .chips { display: flex; align-items: center; gap: 5px; margin-bottom: 6px; }
    .chip { display: inline-flex; align-items: center; height: 19px; padding: 0 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; background: #f2f4f0; color: #5f6661; }
    .chip.spelling { background: #fdeceb; color: #b91c1c; }
    .chip.grammar { background: #fdf3e3; color: #b45309; }
    .chip.clarity { background: #eaf0fd; color: #1e40af; }
    .chip.style, .chip.tone { background: #f1ecfd; color: #5b21b6; }
    .src { margin-left: auto; font-size: 10.5px; color: #8b918b; font-weight: 600; }
    .change { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 14.5px; font-weight: 700; line-height: 1.3; margin-bottom: 4px; overflow-wrap: anywhere; }
    .old { text-decoration: line-through; text-decoration-color: rgba(185,28,28,.55); color: #5f6661; font-weight: 600; }
    .arrow { color: #8b918b; font-weight: 500; }
    .new { background: rgba(200,241,105,.6); color: #0f4b39; border-radius: 4px; padding: 0 4px; }
    .note { font-size: 12px; color: #5f6661; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: 8px; }
    .panel-body .note { -webkit-line-clamp: 2; margin-bottom: 6px; }
    .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
    .btn { height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid transparent; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; background: transparent; color: #5f6661; margin: 0; line-height: 1; }
    .btn:hover { background: #f2f4f0; color: #111413; }
    .btn.primary { background: #111413; color: #fff; }
    .btn.primary:hover { background: #0f4b39; }
    .err { color: #b91c1c; font-size: 11px; margin-top: 4px; }
    .empty { padding: 18px 10px; text-align: center; color: #5f6661; font-size: 12.5px; }
    .empty strong { display: block; color: #111413; font-size: 13.5px; margin-bottom: 2px; }
  `

  /* ------------------------------ Helpers ------------------------------ */

  function h(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, Math.max(min, max)))
  }

  function prevent(event) {
    event.preventDefault()
    event.stopPropagation()
  }

  function ensureUi() {
    if (ui) return ui
    host = document.createElement('div')
    host.id = 'pencraft-extension-root'
    host.style.cssText = 'all: initial; position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 2147483646; pointer-events: none;'
    const shadow = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = STYLE
    underlay = h('div', 'underlay')
    layer = h('div', 'layer')
    shadow.append(style, underlay, layer)
    document.documentElement.appendChild(host)
    ui = { host, shadow, underlay, layer }
    return ui
  }

  function isEditableElement(el) {
    if (!(el instanceof Element)) return null
    const tag = el.tagName
    if (tag === 'TEXTAREA') {
      if (el.disabled || el.readOnly) return null
      return { el, kind: 'input' }
    }
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      if (!INPUT_TYPES.has(type) || el.disabled || el.readOnly) return null
      return { el, kind: 'input' }
    }
    if (el.isContentEditable) {
      let root = el
      while (root.parentElement && root.parentElement.isContentEditable) root = root.parentElement
      if (root.getAttribute('aria-disabled') === 'true') return null
      const role = root.getAttribute('role')
      if (role === 'textbox' || root.isContentEditable) return { el: root, kind: 'ce' }
    }
    return null
  }

  function editableFromTarget(target) {
    let node = target && target.nodeType === 3 ? target.parentElement : target
    if (!(node instanceof Element)) {
      const selected = document.activeElement
      return selected instanceof Element ? isEditableElement(selected) : null
    }
    let cur = node
    while (cur) {
      const hit = isEditableElement(cur)
      if (hit) return hit
      cur = cur.parentElement
    }
    return null
  }

  function extractEditable(el) {
    const parts = []
    const map = []
    let pos = 0
    let lastChar = ''
    const push = (text) => {
      if (!text) return
      parts.push(text)
      pos += text.length
      lastChar = text[text.length - 1]
    }
    const walk = (node) => {
      if (node.nodeType === 3) {
        const raw = node.nodeValue || ''
        if (!raw) return
        const text = raw.replace(/\u00a0/g, ' ')
        map.push({ node, start: pos, end: pos + text.length })
        push(text)
        return
      }
      if (node.nodeType !== 1) return
      const tag = node.tagName
      if (tag === 'BR') {
        push('\n')
        return
      }
      let style = null
      try {
        style = window.getComputedStyle(node)
      } catch {
        style = null
      }
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return
      const block = BLOCK_TAGS.has(tag)
      if (block && pos > 0 && lastChar !== '\n') push('\n')
      const children = node.shadowRoot ? node.shadowRoot.childNodes : node.childNodes
      for (const child of children) walk(child)
      if (block && pos > 0 && lastChar !== '\n') push('\n')
    }
    walk(el)
    return { text: parts.join(''), map }
  }

  function readText() {
    if (!active) return ''
    if (active.kind === 'input') return String(active.el.value || '').slice(0, MAX_CHARS)
    return extractEditable(active.el).text.slice(0, MAX_CHARS)
  }

  function rangeFromMap(map, start, end) {
    let first = null
    let last = null
    for (const entry of map) {
      if (entry.end <= entry.start) continue
      if (!first && entry.end > start) first = entry
      if (entry.start < end) last = entry
    }
    if (!first || !last) return null
    if (last.end <= start || first.start >= end) return null
    const startOffset = Math.max(0, Math.min(first.end - first.start, start - first.start))
    const endOffset = Math.max(0, Math.min(last.end - last.start, end - last.start))
    if (first === last && endOffset <= startOffset) return null
    const range = document.createRange()
    try {
      range.setStart(first.node, startOffset)
      range.setEnd(last.node, endOffset)
    } catch {
      return null
    }
    return range
  }

  /* --------------------------- Rect measurement --------------------------- */

  function clipRects(rects, control) {
    const left = Math.max(control.left, 0)
    const top = Math.max(control.top, 0)
    const right = Math.min(control.right, window.innerWidth)
    const bottom = Math.min(control.bottom, window.innerHeight)
    const out = []
    for (const rect of rects) {
      const x1 = Math.max(rect.x, left)
      const y1 = Math.max(rect.y, top)
      const x2 = Math.min(rect.x + rect.width, right)
      const y2 = Math.min(rect.y + rect.height, bottom)
      if (x2 - x1 > 1 && y2 - y1 > 1) out.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 })
    }
    return out
  }

  function ceRects(map, start, end, control) {
    const range = rangeFromMap(map, start, end)
    if (!range) return []
    const rects = []
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0.5 && rect.height > 0.5) rects.push({ x: rect.left, y: rect.top, width: rect.width, height: rect.height })
    }
    return clipRects(rects, control)
  }

  function prepareMirror(el) {
    if (!mirror) {
      mirror = document.createElement('div')
      mirror.setAttribute('aria-hidden', 'true')
      mirror.style.cssText = 'position: fixed; left: 0; top: 0; visibility: hidden; pointer-events: none; z-index: -2147483647; overflow: hidden; margin: 0;'
      document.documentElement.appendChild(mirror)
    }
    const cs = window.getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const s = mirror.style
    s.boxSizing = 'border-box'
    s.width = `${rect.width}px`
    s.height = 'auto'
    s.left = `${rect.left}px`
    s.top = `${rect.top}px`
    s.fontFamily = cs.fontFamily
    s.fontSize = cs.fontSize
    s.fontWeight = cs.fontWeight
    s.fontStyle = cs.fontStyle
    s.fontVariant = cs.fontVariant
    s.letterSpacing = cs.letterSpacing
    s.wordSpacing = cs.wordSpacing
    s.lineHeight = cs.lineHeight
    s.textTransform = cs.textTransform
    s.textIndent = cs.textIndent
    s.textAlign = cs.textAlign
    s.direction = cs.direction
    s.padding = cs.padding
    s.borderStyle = 'solid'
    s.borderColor = 'transparent'
    s.borderWidth = `${cs.borderTopWidth} ${cs.borderRightWidth} ${cs.borderBottomWidth} ${cs.borderLeftWidth}`
    s.borderRadius = '0'
    s.whiteSpace = el.tagName === 'INPUT' ? 'pre' : 'pre-wrap'
    s.overflowWrap = el.tagName === 'INPUT' ? 'normal' : 'break-word'
    s.wordBreak = cs.wordBreak
    s.tabSize = cs.tabSize
    return { rect }
  }

  function inputRects(el, text, start, end) {
    if (el.tagName === 'INPUT' && el.type && !INPUT_TYPES.has(el.type.toLowerCase())) return []
    const control = el.getBoundingClientRect()
    if (control.width < 4 || control.height < 4) return []
    const clipLeft = control.left + el.clientLeft
    const clipTop = control.top + el.clientTop
    const container = {
      left: clipLeft,
      top: clipTop,
      right: clipLeft + el.clientWidth,
      bottom: clipTop + el.clientHeight,
    }
    prepareMirror(el)
    mirror.textContent = ''
    const before = document.createTextNode(text.slice(0, start))
    const span = document.createElement('span')
    span.textContent = text.slice(start, end) || ' '
    const after = document.createTextNode(text.slice(end))
    mirror.append(before, span, after)
    const rects = []
    const range = document.createRange()
    range.selectNodeContents(span)
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0.5 && rect.height > 0.5) {
        rects.push({ x: rect.left - el.scrollLeft, y: rect.top - el.scrollTop, width: rect.width, height: rect.height })
      }
    }
    return clipRects(rects, container)
  }

  /* ------------------------------ Checks ------------------------------ */

  function request(type, fields) {
    return new Promise((resolve) => {
      const id = `q${++reqSeq}`
      const timer = setTimeout(() => {
        if (pending.delete(id)) resolve({ error: 'timeout' })
      }, 15000)
      pending.set(id, (msg) => {
        clearTimeout(timer)
        resolve(msg)
      })
      try {
        const sent = chrome.runtime.sendMessage({ type, id, ...fields })
        if (sent && typeof sent.catch === 'function') {
          sent.catch(() => {
            if (pending.delete(id)) {
              clearTimeout(timer)
              resolve({ error: 'offline' })
            }
          })
        }
      } catch {
        if (pending.delete(id)) {
          clearTimeout(timer)
          resolve({ error: 'offline' })
        }
      }
    })
  }

  function signature(issue, text) {
    const ctx = `${text.slice(Math.max(0, issue.start - 10), issue.start)}|${text.slice(issue.end, issue.end + 10)}`
    let hash = 5381
    for (let i = 0; i < ctx.length; i++) hash = ((hash << 5) + hash + ctx.charCodeAt(i)) | 0
    return `${issue.category}|${issue.original}|${issue.replacement}|${hash}`
  }

  function mergeIssues(base, extra) {
    const candidates = [...base, ...extra]
      .filter((issue) => issue && Number.isFinite(issue.start) && Number.isFinite(issue.end) && issue.end > issue.start)
      .sort(
        (a, b) =>
          a.start - b.start ||
          b.end - b.start - (a.end - a.start) ||
          (a.source === 'ai' ? 1 : 0) - (b.source === 'ai' ? 1 : 0),
      )
    const out = []
    let lastEnd = -1
    for (const issue of candidates) {
      if (issue.start < lastEnd) continue
      out.push({ ...issue, id: `${issue.source === 'ai' ? 'ai' : 'b'}-${issue.start}-${issue.end}` })
      lastEnd = issue.end
    }
    return out
  }

  function rebuildIssues() {
    if (!active) {
      issues = []
      scheduleRender()
      return
    }
    const text = currentText
    issues = mergeIssues(coreIssues, aiText === text ? aiIssues : []).filter((issue) => {
      if (issue.end > text.length) return false
      if (dismissed.has(signature(issue, text))) return false
      return true
    })
    if (hoverIssueId && !issues.some((issue) => issue.id === hoverIssueId)) hoverIssueId = null
    scheduleRender()
  }

  function scheduleOffline(text, delay) {
    clearTimeout(offlineTimer)
    const seq = ++checkSeq
    offlinePending = true
    scheduleRender()
    offlineTimer = setTimeout(() => {
      offlineTimer = null
      void runOffline(text, seq)
    }, delay)
  }

  async function runOffline(text, seq) {
    const result = await request('pc-check', { text })
    if (!active || seq !== checkSeq) return
    offlinePending = false
    if (!result || result.error) {
      if (result && result.error === 'offline') onBridge(false)
      scheduleRender()
      return
    }
    coreIssues = Array.isArray(result.issues) ? result.issues : []
    rebuildIssues()
    scheduleAi(text, seq)
  }

  function scheduleAi(text, seq) {
    clearTimeout(aiTimer)
    if (!text.trim() || aiText === text) {
      aiPending = false
      scheduleRender()
      return
    }
    aiPending = true
    scheduleRender()
    aiTimer = setTimeout(async () => {
      aiTimer = null
      if (!active || seq !== checkSeq) return
      const result = await request('pc-check-ai', { text })
      if (!active || seq !== checkSeq) return
      aiPending = false
      if (result && !result.error && Array.isArray(result.issues)) {
        aiIssues = result.issues
        aiText = text
      } else {
        aiText = text
      }
      rebuildIssues()
    }, AI_DEBOUNCE)
  }

  function cancelTimers() {
    clearTimeout(offlineTimer)
    clearTimeout(aiTimer)
    offlineTimer = null
    aiTimer = null
    offlinePending = false
    aiPending = false
  }

  function textChanged(text) {
    if (text === currentText) return
    currentText = text
    cancelTimers()
    checkSeq++
    aiIssues = []
    aiText = ''
    if (hoverIssueId) hoverIssueId = null
    const immediate = /[.!?\n]\s*$/.test(text)
    scheduleOffline(text, immediate ? IMMEDIATE_DEBOUNCE : OFFLINE_DEBOUNCE)
    scheduleRender()
  }

  /* ------------------------------ Apply fixes ------------------------------ */

  function applyIssue(issue) {
    if (!active) return false
    const el = active.el
    try {
      if (active.kind === 'input') {
        const before = String(el.value || '')
        if (issue.end > before.length) return false
        el.focus({ preventScroll: true })
        try {
          el.setSelectionRange(issue.start, issue.end)
        } catch {
          return false
        }
        let ok = false
        try {
          ok = document.execCommand('insertText', false, issue.replacement)
        } catch {
          ok = false
        }
        if (ok && String(el.value || '') !== before) return true
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
        const next = before.slice(0, issue.start) + issue.replacement + before.slice(issue.end)
        if (setter) setter.call(el, next)
        else el.value = next
        try {
          const caret = issue.start + issue.replacement.length
          el.setSelectionRange(caret, caret)
        } catch {
          // Some input types have no selection.
        }
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: issue.replacement }))
        return true
      }
      const { map } = extractEditable(el)
      const range = rangeFromMap(map, issue.start, issue.end)
      if (!range) return false
      el.focus({ preventScroll: true })
      const selection = window.getSelection()
      if (!selection) return false
      selection.removeAllRanges()
      selection.addRange(range)
      let ok = false
      try {
        ok = document.execCommand('insertText', false, issue.replacement)
      } catch {
        ok = false
      }
      if (ok) return true
      const working = range.cloneRange()
      working.deleteContents()
      const node = document.createTextNode(issue.replacement)
      working.insertNode(node)
      const after = document.createRange()
      after.setStartAfter(node)
      after.collapse(true)
      selection.removeAllRanges()
      selection.addRange(after)
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: issue.replacement }))
      return true
    } catch {
      return false
    }
  }

  function acceptIssue(issue) {
    if (!active || !issues.some((item) => item.id === issue.id)) return false
    if (!applyIssue(issue)) return false
    hoverIssueId = null
    const textAfter = readText()
    const changed = textAfter !== currentText
    cancelTimers()
    checkSeq++
    aiIssues = []
    aiText = ''
    if (changed) currentText = textAfter
    const delta = issue.replacement.length - (issue.end - issue.start)
    const replaceEnd = issue.start + issue.replacement.length
    const shift = (item) =>
      item.end <= issue.start ? item : item.start >= issue.end ? { ...item, start: item.start + delta, end: item.end + delta } : item
    const survives = (item) => !(item.start < replaceEnd && item.end > issue.start)
    coreIssues = coreIssues.filter((item) => item.id !== issue.id && survives(item)).map(shift)
    aiIssues = aiIssues.filter((item) => item.id !== issue.id && survives(item)).map(shift)
    rebuildIssues()
    scheduleOffline(currentText, 260)
    return true
  }

  function dismissIssue(issue) {
    if (!active) return
    dismissed.add(signature(issue, currentText))
    coreIssues = coreIssues.filter((item) => item.id !== issue.id)
    aiIssues = aiIssues.filter((item) => item.id !== issue.id)
    if (hoverIssueId === issue.id) hoverIssueId = null
    rebuildIssues()
  }

  function addToDictionary(issue) {
    const word = String(issue.original || '').trim()
    if (!word) return
    void request('pc-add-dictionary', { word })
    const lower = word.toLowerCase()
    const drop = (item) =>
      item.id === issue.id || (item.category === 'Spelling' && String(item.original || '').trim().toLowerCase() === lower)
    coreIssues = coreIssues.filter((item) => !drop(item))
    aiIssues = aiIssues.filter((item) => !drop(item))
    if (hoverIssueId === issue.id) hoverIssueId = null
    rebuildIssues()
  }

  /* ------------------------------- UI build ------------------------------- */

  function readRect(node) {
    const rect = node.getBoundingClientRect()
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
  }

  function buildActions(issue, errNode) {
    const actions = h('div', 'actions')
    const accept = h('button', 'btn primary', 'Accept')
    accept.type = 'button'
    accept.addEventListener('mousedown', prevent)
    accept.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (!acceptIssue(issue)) {
        errNode.textContent = 'Could not change the text in this field.'
        errNode.style.display = 'block'
      }
    })
    const dismiss = h('button', 'btn', 'Dismiss')
    dismiss.type = 'button'
    dismiss.addEventListener('mousedown', prevent)
    dismiss.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      dismissIssue(issue)
    })
    actions.append(accept, dismiss)
    if (issue.category === 'Spelling') {
      const dict = h('button', 'btn', 'Add to dictionary')
      dict.type = 'button'
      dict.addEventListener('mousedown', prevent)
      dict.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        addToDictionary(issue)
      })
      actions.append(dict)
    }
    return actions
  }

  function buildIssueContent(issue, errNode) {
    const chips = h('div', 'chips')
    chips.append(h('span', `chip ${String(issue.category).toLowerCase()}`, issue.category), h('span', 'src', issue.source === 'ai' ? 'AI' : 'Built-in'))
    const change = h('div', 'change')
    change.append(h('span', 'old', issue.original), h('span', 'arrow', '\u2192'), h('span', 'new', issue.replacement || 'remove'))
    const note = h('div', 'note', issue.note || '')
    return [chips, change, note, buildActions(issue, errNode)]
  }

  function buildCard(issue) {
    const card = h('div', 'card')
    card.setAttribute('role', 'dialog')
    card.addEventListener('mousedown', prevent)
    const err = h('div', 'err')
    err.style.display = 'none'
    card.append(...buildIssueContent(issue, err), err)
    return card
  }

  function buildPanel() {
    const panel = h('div', 'panel')
    panel.addEventListener('mousedown', prevent)
    const head = h('div', 'panel-head')
    head.append(h('span', '', issues.length ? `${issues.length} fix${issues.length === 1 ? '' : 'es'}` : 'Pencraft'))
    if (aiPending) head.append(h('span', 'tag', 'AI checking\u2026'))
    const close = h('button', 'x', '\u00d7')
    close.type = 'button'
    close.setAttribute('aria-label', 'Close')
    close.addEventListener('mousedown', prevent)
    close.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      panelOpen = false
      scheduleRender()
    })
    head.append(close)
    const body = h('div', 'panel-body')
    if (issues.length === 0) {
      const empty = h('div', 'empty')
      const checking = offlinePending || aiPending
      empty.append(
        h('strong', '', checking ? 'Checking your text\u2026' : 'No fixes needed'),
        h('span', '', checking ? 'Built-in checks run first. AI follows when you pause.' : 'Keep writing. Pencraft checks quietly.'),
      )
      body.append(empty)
    } else {
      for (const issue of issues) {
        const row = h('div', 'row')
        const err = h('div', 'err')
        err.style.display = 'none'
        row.append(...buildIssueContent(issue, err), err)
        body.append(row)
      }
    }
    panel.append(head, body)
    return panel
  }

  function placePopup(node, anchor) {
    node.style.left = '0px'
    node.style.top = '0px'
    node.style.visibility = 'hidden'
    const width = node.offsetWidth || 320
    const height = node.offsetHeight || 140
    const x = clamp(anchor.x + anchor.width / 2 - width / 2, 8, Math.max(8, window.innerWidth - width - 8))
    let y = anchor.y - height - 10
    if (y < 8) y = anchor.y + anchor.height + 10
    y = clamp(y, 8, Math.max(8, window.innerHeight - height - 8))
    node.style.left = `${Math.round(x)}px`
    node.style.top = `${Math.round(y)}px`
    node.style.visibility = 'visible'
  }

  function placePanel(panel, control, pillX, pillY) {
    panel.style.left = '0px'
    panel.style.top = '0px'
    panel.style.visibility = 'hidden'
    const width = panel.offsetWidth || 330
    const height = panel.offsetHeight || 180
    const x = clamp(control.right - width, 8, Math.max(8, window.innerWidth - width - 8))
    let y = pillY - height - 8
    if (y < 8) y = Math.min(control.top + 8, Math.max(8, window.innerHeight - height - 8))
    y = clamp(y, 8, Math.max(8, window.innerHeight - height - 8))
    panel.style.left = `${Math.round(x)}px`
    panel.style.top = `${Math.round(y)}px`
    panel.style.visibility = 'visible'
  }

  function pillPosition(control) {
    return {
      x: clamp(control.right - 34 - 10, 6, Math.max(6, window.innerWidth - 40)),
      y: clamp(control.bottom - 34 - 10, 6, Math.max(6, window.innerHeight - 40)),
    }
  }

  function scheduleRender() {
    if (renderQueued) return
    renderQueued = true
    requestAnimationFrame(() => {
      renderQueued = false
      render()
    })
  }

  function render() {
    if (!ui) return
    underlay.textContent = ''
    layer.textContent = ''
    measured.clear()
    if (!active || !active.el || !active.el.isConnected || !bridgeConnected) return
    const el = active.el
    const control = el.getBoundingClientRect()
    if (control.width < 4 || control.height < 4) return

    let ceData = null
    if (active.kind === 'ce') {
      ceData = extractEditable(el)
      // Keep currentText in sync if the page changed the text without an input event.
      const fresh = ceData.text.slice(0, MAX_CHARS)
      if (fresh !== currentText && !offlinePending && !offlineTimer) textChanged(fresh)
    }

    for (const issue of issues) {
      const rects =
        active.kind === 'input'
          ? inputRects(el, currentText, issue.start, issue.end)
          : ceRects(ceData.map, issue.start, issue.end, control)
      if (rects.length) measured.set(issue.id, rects)
      for (const rect of rects) {
        const line = h('span', `ul ${issue.category}${hoverIssueId === issue.id ? ' active' : ''}`)
        line.style.left = `${rect.x}px`
        line.style.top = `${rect.y + rect.height + 1}px`
        line.style.width = `${Math.max(4, rect.width)}px`
        underlay.appendChild(line)
      }
    }

    const checking = issues.length === 0 && (offlinePending || aiPending)
    const pill = h('button', 'pill')
    pill.type = 'button'
    if (checking) {
      pill.classList.add('checking')
      pill.appendChild(h('span', 'spin'))
      pill.title = 'Checking\u2026'
    } else if (issues.length > 0) {
      pill.classList.add(
        issues.some((issue) => issue.category === 'Spelling')
          ? 'has'
          : issues.some((issue) => issue.category === 'Grammar')
            ? 'grammar'
            : 'other',
      )
      pill.textContent = issues.length > 99 ? '99+' : String(issues.length)
      pill.title = `${issues.length} fix${issues.length === 1 ? '' : 'es'} ready`
    } else {
      pill.classList.add('clean')
      pill.textContent = '\u2713'
      pill.title = 'No fixes needed'
    }
    pill.setAttribute('aria-label', pill.title)
    const pillPos = pillPosition(control)
    pill.style.left = `${pillPos.x}px`
    pill.style.top = `${pillPos.y}px`
    pill.addEventListener('mousedown', prevent)
    pill.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      panelOpen = !panelOpen
      hoverIssueId = null
      scheduleRender()
    })
    layer.appendChild(pill)

    const hovered = !panelOpen && hoverIssueId ? issues.find((issue) => issue.id === hoverIssueId) : null
    if (hovered) {
      const card = buildCard(hovered)
      layer.appendChild(card)
      const anchor = measured.get(hovered.id)?.[0] || {
        x: control.left,
        y: control.top,
        width: control.width,
        height: control.height,
      }
      placePopup(card, anchor)
    }

    if (panelOpen) {
      const panel = buildPanel()
      layer.appendChild(panel)
      placePanel(panel, control, pillPos.x, pillPos.y)
    }
  }

  /* ------------------------------ Hover logic ------------------------------ */

  function clearHideTimer() {
    if (hideCardTimer) clearTimeout(hideCardTimer)
    hideCardTimer = null
  }

  function findIssueAt(x, y) {
    let best = null
    for (const issue of issues) {
      for (const rect of measured.get(issue.id) || []) {
        if (x < rect.x - 3 || x > rect.x + rect.width + 3) continue
        if (y < rect.y - 2 || y > rect.y + rect.height + 9) continue
        const distance = Math.abs(y - (rect.y + rect.height))
        if (!best || distance < best.distance) best = { id: issue.id, distance }
      }
    }
    return best ? best.id : null
  }

  function onPointerMove(event) {
    if (!active || !bridgeConnected) return
    if (event.target === host) {
      clearHideTimer()
      return
    }
    if (panelOpen) return
    const hit = findIssueAt(event.clientX, event.clientY)
    if (hit) {
      clearHideTimer()
      if (hoverIssueId !== hit) {
        hoverIssueId = hit
        scheduleRender()
      }
      return
    }
    if (hoverIssueId) {
      clearHideTimer()
      hideCardTimer = setTimeout(() => {
        hideCardTimer = null
        hoverIssueId = null
        scheduleRender()
      }, 220)
    }
  }

  /* --------------------------- Activation lifecycle --------------------------- */

  function sendUrl() {
    try {
      chrome.runtime.sendMessage({ type: 'active-url', url: location.href })
    } catch {
      // Extension was reloaded; ignore.
    }
  }

  function activate(hit, force) {
    if (!hit || !hit.el || !hit.el.isConnected) return
    if (active && active.el === hit.el) return
    if (active) deactivate()
    active = hit
    issues = []
    coreIssues = []
    aiIssues = []
    aiText = ''
    dismissed = new Set()
    hoverIssueId = null
    panelOpen = false
    currentText = readText()
    ensureUi()
    sendUrl()
    if (bridgeConnected) {
      scheduleOffline(currentText, force ? 20 : 40)
    }
    scheduleRender()
  }

  function deactivate() {
    if (!active) return
    active = null
    cancelTimers()
    checkSeq++
    issues = []
    coreIssues = []
    aiIssues = []
    aiText = ''
    currentText = ''
    dismissed = new Set()
    hoverIssueId = null
    panelOpen = false
    measured.clear()
    clearHideTimer()
    scheduleRender()
  }

  function onBridge(next) {
    if (bridgeConnected === next) return
    bridgeConnected = next
    if (!next && active) {
      cancelTimers()
      checkSeq++
      coreIssues = []
      aiIssues = []
      issues = []
      hoverIssueId = null
      panelOpen = false
    }
    if (next && active) {
      scheduleOffline(currentText, 30)
      sendUrl()
    }
    scheduleRender()
  }

  function onInputEvent(event) {
    if (!active) return
    const target = event.target
    if (!(target === active.el || (active.kind === 'ce' && active.el.contains(target)))) return
    const text = readText()
    if (text !== currentText) {
      textChanged(text)
    } else {
      scheduleRender()
    }
  }

  /* -------------------------------- Events -------------------------------- */

  document.addEventListener(
    'focusin',
    (event) => {
      const hit = editableFromTarget(event.target)
      if (hit) activate(hit, false)
    },
    true,
  )

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!(event.target instanceof Node)) return
      if (event.target === host) return
      if (!panelOpen) {
        // A click in the page closes the review panel.
        panelOpen = false
        if (hoverIssueId) hoverIssueId = null
      }
      const hit = editableFromTarget(event.target)
      if (hit) {
        setTimeout(() => {
          if (!active || active.el !== hit.el) activate(hit, false)
        }, 0)
      }
    },
    true,
  )

  document.addEventListener(
    'focusout',
    () => {
      setTimeout(() => {
        if (!active) return
        const focused = document.activeElement
        if (focused === active.el) return
        if (active.kind === 'ce' && focused instanceof Node && active.el.contains(focused)) return
        if (focused === host) return
        deactivate()
      }, 0)
    },
    true,
  )

  document.addEventListener('input', onInputEvent, true)
  document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
  document.addEventListener('selectionchange', () => {
    // Selection changes are handled through scroll/render events below.
  })

  const scheduleLayout = () => scheduleRender()
  window.addEventListener('scroll', scheduleLayout, true)
  window.addEventListener('resize', scheduleLayout, true)
  window.addEventListener('keyup', scheduleLayout, true)

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'pc-bridge') {
      onBridge(Boolean(msg.connected))
      return
    }
    if (msg.type === 'pc-result') {
      const callback = pending.get(msg.id)
      if (callback) {
        pending.delete(msg.id)
        callback(msg)
      }
    }
  })

  // Connect on load: read the bridge status and watch for an already focused field.
  try {
    chrome.runtime.sendMessage({ type: 'status' }, (status) => {
      if (status && status.connected) onBridge(true)
    })
  } catch {
    // Extension context invalidated.
  }

  setTimeout(() => {
    const initial = document.activeElement instanceof Element ? isEditableElement(document.activeElement) : null
    if (initial) activate(initial, true)
  }, 250)

  setInterval(() => {
    if (active) sendUrl()
  }, 5000)
})()
