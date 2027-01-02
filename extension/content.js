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
  const PEN_SIZE = 24
  const PEN_EDGE = 6
  const OFFLINE_DEBOUNCE = 280
  const IMMEDIATE_DEBOUNCE = 30
  const AI_DEBOUNCE = 1050
  const INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', ''])
  const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'SECTION', 'ARTICLE', 'UL', 'OL', 'TABLE', 'TBODY'])
  // Sensitive fields are never read or sent to the bridge, even when a site
  // does not label them with autocomplete. Keep these patterns conservative:
  // they only match whole tokens or common security wording.
  const SENSITIVE_AUTOCOMPLETE = /(?:^|\s)(?:current-password|new-password|one-time-code|cc-[\w-]+|password)(?:\s|$)/i
  const SENSITIVE_ATTRIBUTE = /(?:^|[^a-z0-9])(?:password|passwd|passcode|pwd|otp|totp|mfa|2fa|cvv2?|cvc|csc|cardnumber|card-number|card_number|creditcard|credit-card|credit_card|debitcard|debit-card|debit_card|iban|routingnumber|routing-number|routing_number|securitycode|security-code|security_code|onetimecode|one-time-code|one_time_code|socialsecurity|social-security|ssn)(?:$|[^a-z0-9])/i
  const SENSITIVE_LABEL = /\b(?:password|passcode|one[- ]time (?:code|password)|verification code|security code|card number|credit card|debit card|cardholder|name on card|expir(?:y|ation) date|cvv|cvc|iban|routing number|social security|ssn)\b/i
  const SENSITIVE_ATTRIBUTES = ['name', 'id', 'placeholder', 'aria-label', 'data-testid']

  let bridgeConnected = false
  let checkError = ''
  let active = null // { el, kind: 'input' | 'ce' }
  let issues = []
  let coreIssues = []
  let aiIssues = []
  let aiText = ''
  let aiPending = false
  let aiFallback = ''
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
  let correctionBusy = false
  let correctionSequence = 0
  let correctionError = ''
  let correctionAlert = null
  let actionPress = null
  let actionPressTimer = null
  let mirror = null
  const measured = new Map()
  const pending = new Map()
  let ui = null
  let host = null
  let underlay = null
  let hoverCard = null
  let layer = null
  let snippets = []
  let tone = null
  let showTone = true
  let snippetPicker = null // { at } while the backslash chooser is open
  let pickerEl = null // kept alive in the shadow root so unrelated renders cannot drop focus
  let snippetFilter = ''
  let snippetIndex = 0
  let expanding = false
  // Bubble state: per-site position, per-site off switch, drag and the assist card.
  const SITE = location.hostname || location.origin
  let bubbleOffsets = {}
  let offSites = []
  let siteOff = false
  let sitePrefsReady = false
  let drag = null
  let menuOpen = false
  let bubbleWrap = null
  let bubbleTile = null
  let bubblePos = { x: 0, y: 0 }
  let activePlacement = null
  let activeObstacles = []
  let layoutResizeObserver = null
  let layoutMutationObserver = null
  let layoutBodyObserver = null
  let layoutTimer = null
  let assistEl = null
  let assistParts = null
  let savedSel = null
  let draftText = ''
  let writeBusy = false
  let writeSeq = 0
  let writeError = ''
  let lastAsk = ''
  const PEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z"/><path d="M5.6 18.4 11.8 12"/></svg>'
  const POWER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v9"/><path d="M6.4 6.4a8 8 0 1 0 11.2 0"/></svg>'
  const GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>'
  const QUICK = [
    ['Improve', 'Fix mistakes and make it read better. Keep my meaning and tone.'],
    ['Shorter', 'Make it shorter. Keep the meaning.'],
    ['More formal', 'Rewrite it in a polite, professional tone.'],
    ['Friendlier', 'Rewrite it in a warm, friendly tone.'],
  ]
  const TONE_EMOJI = { neutral: '\u{1F610}', confident: '\u{1F60E}', friendly: '\u{1F60A}', formal: '\u{1F9D0}', casual: '\u{1F604}', diplomatic: '\u{1F91D}', empathetic: '\u{1F497}', direct: '\u{1F3AF}', optimistic: '\u{1F31F}' }

  /* ------------------------------ Styles ------------------------------ */

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .underlay, .layer { position: fixed; inset: 0; pointer-events: none; }
    .ul { position: fixed; height: 3px; border-radius: 3px; opacity: .92; pointer-events: none; box-shadow: 0 1px 0 rgba(255,255,255,.55); transition: height .1s ease, opacity .1s ease; }
    .ul.active { height: 4px; opacity: 1; }
    .ul.sentence { height: 4px; opacity: 1; background: #c8f169; box-shadow: 0 0 0 1px rgba(23,105,79,.55); }
    .sentence-summary { display: flex; flex-direction: column; gap: 1px; font-size: 11px; line-height: 1.35; color: #5f6661; background: #e7f1ec; border-radius: 8px; padding: 5px 8px; margin-top: 6px; }
    .sentence-summary strong { color: #17694f; }
    .ul.Spelling { background: #e04646; }
    .ul.Grammar { background: #e05a2b; }
    .ul.Clarity { background: #2563eb; }
    .ul.Style, .ul.Tone { background: #7c3aed; }
    .bwrap { position: fixed; display: flex; pointer-events: auto; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; }
    .btile { position: relative; width: 24px; height: 24px; border-radius: 10px; border: 1px solid rgba(134, 239, 172, 0.55); background: #c8f169; color: #111413; display: grid; place-items: center; padding: 0; margin: 0; cursor: pointer; transition: transform .12s ease; touch-action: none; }
    .btile:hover { transform: scale(1.06); }
    .btile.dragging { cursor: grabbing; transform: scale(1.08); }
    .btile svg { width: 18px; height: 18px; display: block; }
    .bcount { position: absolute; top: -6px; right: -6px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 999px; background: #dc3d3d; color: #fff; font: 800 10.5px/17px 'Segoe UI', system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 2px #fff; }
    .bdot { position: absolute; top: -3px; right: -3px; width: 9px; height: 9px; border-radius: 50%; background: #8b918b; box-shadow: 0 0 0 2px #fff; }
    .bdot.warn { background: #b45309; }
    .btile.checking::after { content: ''; position: absolute; inset: -3px; border-radius: 12px; border: 2px solid transparent; border-top-color: #17694f; animation: pc-spin .9s linear infinite; }
    .bctls { position: absolute; display: flex; align-items: center; gap: 2px; height: 30px; padding: 0 4px; border-radius: 999px; background: #fff; border: 1px solid rgba(17,20,19,.14); box-shadow: 0 2px 8px rgba(17,20,19,.16); visibility: hidden; opacity: 0; pointer-events: none; transition: opacity .12s ease; }
    .bwrap.ctls-below .bctls { top: 100%; left: 0; }
    .bwrap.ctls-above .bctls { bottom: 100%; left: 0; }
    .bwrap.ctls-right .bctls { left: 100%; top: 0; }
    .bwrap.ctls-left .bctls { right: 100%; top: 0; }
    .bwrap:hover .bctls, .bwrap:has(:focus-visible) .bctls { visibility: visible; opacity: 1; pointer-events: auto; }
    .bctl { width: 24px; height: 24px; border: 0; border-radius: 50%; background: transparent; color: #3d4440; display: grid; place-items: center; padding: 0; margin: 0; cursor: pointer; }
    .bctl:hover { background: #eef1ea; color: #111413; }
    .bctl svg { width: 14px; height: 14px; display: block; }
    .bmenu { position: fixed; pointer-events: auto; min-width: 210px; background: #fff; border: 1px solid rgba(17,20,19,.15); border-radius: 10px; box-shadow: 0 8px 24px rgba(17,20,19,.2); padding: 4px; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12.5px; color: #111413; }
    .bmenu button { display: block; width: 100%; text-align: left; border: 0; background: transparent; padding: 7px 10px; border-radius: 7px; font: inherit; color: inherit; cursor: pointer; }
    .bmenu button:hover { background: #f2f4f0; }
    .assist { position: fixed; width: 360px; max-width: calc(100vw - 16px); max-height: min(560px, calc(100vh - 16px)); display: none; flex-direction: column; pointer-events: auto; background: #fff; color: #111413; border: 1px solid rgba(17,20,19,.15); border-radius: 14px; box-shadow: 0 12px 32px rgba(17,20,19,.22); overflow: hidden; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12.5px; text-align: left; }
    .assist.open { display: flex; }
    .a-head { display: flex; align-items: center; gap: 8px; padding: 10px 10px 9px 12px; border-bottom: 1px solid rgba(17,20,19,.1); flex-shrink: 0; }
    .a-logo { width: 24px; height: 24px; border-radius: 7px; background: #c8f169; color: #111413; display: grid; place-items: center; box-shadow: inset 0 0 0 1px rgba(17,20,19,.12); }
    .a-logo svg { width: 14px; height: 14px; display: block; }
    .a-title { font-weight: 800; font-size: 13px; }
    .a-head .x { margin-left: auto; border: 0; background: transparent; cursor: pointer; color: #5f6661; font-size: 17px; line-height: 1; padding: 3px 7px; border-radius: 6px; }
    .a-head .x:hover { background: #f2f4f0; }
    .a-body { overflow-y: auto; }
    .a-sec { padding: 10px 12px; }
    .a-sec + .a-sec { border-top: 1px solid rgba(17,20,19,.1); }
    .a-sec-head { display: flex; align-items: center; gap: 7px; margin-bottom: 8px; font-weight: 800; font-size: 13px; }
    .a-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #f2f4f0; color: #5f6661; font-size: 11px; font-weight: 800; display: inline-grid; place-items: center; }
    .a-count.on { background: #111413; color: #fff; }
    .a-list { display: flex; flex-direction: column; gap: 7px; }
    .a-list .row { border: 1px solid rgba(17,20,19,.1); border-radius: 10px; padding: 8px 9px; }
    .a-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .a-chip { height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid rgba(17,20,19,.17); background: #fff; color: #111413; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; margin: 0; }
    .a-chip:hover { background: #e7f1ec; }
    .a-ask { display: flex; align-items: flex-end; gap: 6px; border: 1px solid rgba(17,20,19,.17); border-radius: 11px; padding: 6px 6px 6px 10px; }
    .a-ask:focus-within { border-color: #17694f; box-shadow: 0 0 0 3px rgba(23,105,79,.14); }
    .a-ask textarea { flex: 1; border: 0; outline: none; resize: none; font: inherit; font-size: 13px; line-height: 1.4; color: #111413; background: transparent; min-height: 38px; max-height: 110px; padding: 2px 0; margin: 0; }
    .a-send { width: 30px; height: 30px; border-radius: 8px; border: 0; background: #111413; color: #fff; display: grid; place-items: center; cursor: pointer; flex-shrink: 0; margin: 0; padding: 0; font-size: 15px; font-weight: 800; }
    .a-send:disabled { background: #f2f4f0; color: #8b918b; cursor: default; }
    .a-draft { margin-top: 9px; border: 1px solid rgba(23,105,79,.3); background: #f6faf4; border-radius: 11px; padding: 8px 10px 10px; }
    .a-draft-label { font-size: 10.5px; font-weight: 800; color: #0f4b39; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 4px; }
    .a-draft-text { white-space: pre-wrap; font-size: 13px; line-height: 1.5; max-height: 160px; overflow-y: auto; margin-bottom: 8px; }
    .a-status { margin-top: 7px; color: #5f6661; font-size: 12px; }
    .a-err { margin-top: 7px; color: #b91c1c; font-size: 12px; }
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
    .panel-head .tone-chip { background: #f1ecfd; color: #5b21b6; margin-left: 2px; white-space: nowrap; }
    .tone-badge { position: fixed; pointer-events: none; display: inline-flex; align-items: center; gap: 4px; background: #fff; border: 1px solid rgba(17,20,19,.15); border-radius: 999px; padding: 3px 9px; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 11px; font-weight: 700; color: #111413; box-shadow: 0 2px 8px rgba(17,20,19,.12); white-space: nowrap; }
    .picker { pointer-events: auto; position: fixed; width: 300px; max-width: calc(100vw - 16px); background: #fff; border: 1px solid rgba(17,20,19,.17); border-radius: 12px; box-shadow: 0 8px 24px rgba(17,20,19,.2); font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12px; color: #111413; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
    .picker input { height: 30px; border: 1px solid rgba(17,20,19,.17); border-radius: 8px; padding: 0 9px; font: inherit; font-size: 12.5px; outline: none; background: #fff; color: #111413; }
    .picker input:focus { border-color: #17694f; }
    .picker-list { display: flex; flex-direction: column; gap: 3px; max-height: 190px; overflow-y: auto; }
    .picker-item { display: flex; align-items: center; gap: 8px; border: 0; background: transparent; border-radius: 7px; padding: 6px 7px; text-align: left; cursor: pointer; font: inherit; color: inherit; }
    .picker-item.on, .picker-item:hover { background: #e7f1ec; }
    .picker-trigger { font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; font-weight: 700; color: #0f4b39; flex-shrink: 0; }
    .picker-preview { color: #5f6661; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .picker-empty { padding: 12px 8px; color: #5f6661; text-align: center; }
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
    if (ui) {
      if (!host.isConnected) document.documentElement.appendChild(host)
      return ui
    }
    host = document.createElement('div')
    host.id = 'pencraft-extension-root'
    host.style.cssText = 'all: initial; position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 2147483646; pointer-events: none;'
    const shadow = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = STYLE
    underlay = h('div', 'underlay')
    layer = h('div', 'layer')
    correctionAlert = h('div', 'tone-badge')
    correctionAlert.setAttribute('role', 'status')
    correctionAlert.hidden = true
    shadow.append(style, underlay, layer, correctionAlert)
    shadow.append(buildAssist())
    document.documentElement.appendChild(host)
    ui = { host, shadow, underlay, layer }
    return ui
  }

  function focusedElement() {
    let el = document.activeElement
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return el
  }

  function sensitiveLabelText(el) {
    let text = ''
    try {
      if (el.labels && el.labels.length) text += ' ' + Array.from(el.labels).map((label) => label.textContent || '').join(' ')
    } catch {
      // ignore
    }
    try {
      const wrapping = el.closest?.('label')
      if (wrapping) text += ' ' + (wrapping.textContent || '')
    } catch {
      // ignore
    }
    return text
  }

  function isSensitiveField(el) {
    if (SENSITIVE_AUTOCOMPLETE.test(el.getAttribute('autocomplete') || '')) return true
    for (const name of SENSITIVE_ATTRIBUTES) {
      const value = el.getAttribute(name) || el[name] || ''
      if (typeof value === 'string' && value && (SENSITIVE_ATTRIBUTE.test(value) || SENSITIVE_LABEL.test(value))) return true
    }
    const label = sensitiveLabelText(el)
    if (label && SENSITIVE_LABEL.test(label)) return true
    return false
  }

  function isEditableElement(el) {
    if (!(el instanceof Element) || el === document.body || el === document.documentElement) return null
    if (el.getRootNode() === ui?.shadow) return null
    if (el.closest('[aria-readonly="true"],[aria-disabled="true"],[contenteditable="false"]') ||
        /(?:password|one-time-code|cc-)/i.test(el.getAttribute('autocomplete') || '') ||
        getComputedStyle(el).webkitTextSecurity && getComputedStyle(el).webkitTextSecurity !== 'none') return null
    if (isSensitiveField(el)) return null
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
      if (isSensitiveField(root)) return null
      if (root.getAttribute('aria-disabled') === 'true') return null
      const role = root.getAttribute('role')
      if (root === document.body || root === document.documentElement) return null
      if (role === 'textbox' || root.isContentEditable) return { el: root, kind: 'ce' }
    }
    return null
  }

  function editableFromTarget(target) {
    let node = target && target.nodeType === 3 ? target.parentElement : target
    if (!(node instanceof Element)) {
      const selected = focusedElement()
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
      // Ghost/placeholder/background indicator text is not user text:
      // aria-hidden, data-placeholder, placeholder/ghost classes and
      // readonly islands inside a composer are never checked. The editable
      // root itself is never skipped: real composers such as ChatGPT and
      // ProseMirror put data-placeholder / placeholder classes on the
      // contenteditable element while its typed text is real user text.
      if (node !== el &&
          (node.getAttribute?.('aria-hidden') === 'true' ||
           node.hasAttribute?.('data-placeholder') ||
           node.getAttribute?.('contenteditable') === 'false' ||
           node.getAttribute?.('aria-readonly') === 'true' ||
           /(?:^|\s)(?:placeholder|ghost-text|is-placeholder|ProseMirror-placeholder)(?:\s|$)/.test(node.className?.baseVal ?? node.className ?? ''))) return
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
    if (control.width < 4 || control.height < 4 || control.right <= 0 || control.bottom <= 0 || control.left >= window.innerWidth || control.top >= window.innerHeight) {
      if (assistEl) assistEl.classList.remove('open')
      return
    } []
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

  function request(type, fields, timeoutMs = 15000) {
    return new Promise((resolve) => {
      const id = `q${++reqSeq}`
      const timer = setTimeout(() => {
        if (pending.delete(id)) resolve({ error: 'timeout' })
      }, timeoutMs)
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

  function safeSend(msg) {
    try {
      const ret = chrome.runtime.sendMessage(msg)
      if (ret && typeof ret.catch === 'function') ret.catch(() => {})
    } catch {
      // Extension context invalidated.
    }
  }

  async function fetchSnippets() {
    if (!bridgeConnected) return
    const result = await request('pc-snippets', {})
    if (result && !result.error && Array.isArray(result.snippets)) {
      snippets = result.snippets.filter(
        (item) => item && typeof item.trigger === 'string' && item.trigger.length > 1 && typeof item.expansion === 'string' && item.expansion.length > 0,
      )
    }
  }

  function replaceInputRange(el, start, end, text) {
    const before = String(el.value || '')
    if (start < 0 || end > before.length || start > end) return false
    el.focus({ preventScroll: true })
    try {
      el.setSelectionRange(start, end)
    } catch {
      return false
    }
    let ok = false
    try {
      ok = document.execCommand('insertText', false, text)
    } catch {
      ok = false
    }
    if (ok && String(el.value || '') !== before) return true
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    const next = before.slice(0, start) + text + before.slice(end)
    if (setter) setter.call(el, next)
    else el.value = next
    try {
      const caret = start + text.length
      el.setSelectionRange(caret, caret)
    } catch {
      // Some input types have no selection.
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
    return true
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
    checkError = ''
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
      checkError = result?.error || 'Check unavailable'
      if (result && result.error === 'offline') onBridge(false)
      scheduleRender()
      return
    }
    coreIssues = Array.isArray(result.issues) ? result.issues : []
    tone = result.tone || null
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
        aiFallback = ''
      } else {
        aiText = text
        aiFallback = result && result.error ? String(result.error) : 'The selected engine did not return a correction. No other provider was contacted.'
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
    correctionSequence++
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

  const IS_FIREFOX = /\bFirefox\//.test(navigator.userAgent || '')

  // Read one raw character from the editable's text map. extractEditable keeps
  // a 1:1 offset map even when it normalizes non-breaking spaces for checks.
  function rawCharAt(el, index) {
    const { map } = extractEditable(el)
    for (const entry of map) {
      if (index >= entry.start && index < entry.end) {
        const raw = entry.node.nodeValue || ''
        const offset = index - entry.start
        return { node: entry.node, offset, char: raw[offset] || '' }
      }
    }
    return null
  }

  function escapeHtmlText(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }

  // Corrections must operate on the exact eligible field that received the
  // suggestion. Never steal focus from another app or field to make a fix.
  function correctionFieldMatches(target, allowOwnUi = true) {
    if (!target || active !== target || !target.el.isConnected || !bridgeConnected ||
        siteOff || document.hidden || !document.hasFocus()) return false
    const eligible = isEditableElement(target.el)
    if (!eligible || eligible.el !== target.el || eligible.kind !== target.kind) return false
    const focused = focusedElement()
    if (allowOwnUi && host && (focused === host || host.shadowRoot?.contains(focused))) return true
    const focusHit = editableFromTarget(focused)
    return Boolean(focusHit && focusHit.el === target.el && focusHit.kind === target.kind)
  }

  function fullCorrectionText(target) {
    return target.kind === 'input' ? String(target.el.value || '') : extractEditable(target.el).text
  }

  async function applyIssue(issue, target, snapshot) {
    if (!correctionFieldMatches(target) || currentText !== snapshot) return false
    const el = target.el
    const before = fullCorrectionText(target)
    if (before.slice(0, MAX_CHARS) !== snapshot || !Number.isInteger(issue.start) ||
        !Number.isInteger(issue.end) || issue.start < 0 || issue.end < issue.start ||
        issue.end > snapshot.length || typeof issue.original !== 'string' ||
        typeof issue.replacement !== 'string' || before.slice(issue.start, issue.end) !== issue.original) return false
    if (issue.start === issue.end && target.kind !== 'input') {
      correctionError = 'This editor needs a manual insertion to preserve formatting.'
      return false
    }
    const expected = before.slice(0, issue.start) + issue.replacement + before.slice(issue.end)
    if (expected === before) return false
    try {
      // Only restore focus from our own UI; never steal focus from another field.
      el.focus({ preventScroll: true })
      if (!correctionFieldMatches(target, false) || fullCorrectionText(target) !== before) return false
      if (target.kind === 'input') {
        el.setSelectionRange(issue.start, issue.end)
        if (el.selectionStart !== issue.start || el.selectionEnd !== issue.end) return false
      } else {
        const { map } = extractEditable(el)
        const range = rangeFromMap(map, issue.start, issue.end)
        // A range spanning different DOM text nodes may flatten formatting or
        // remove an excluded noneditable island. Only a proven single-node
        // edit is supported until the host's rich-text transaction is verified.
        if (!range || range.startContainer !== range.endContainer || range.startContainer?.nodeType !== 3) {
          correctionError = 'This correction crosses formatting boundaries. Edit it manually to preserve formatting.'
          return false
        }
        if (range.toString().replace(/\u00a0/g, ' ') !== issue.original) return false
        const selection = window.getSelection()
        if (!selection) return false
        selection.removeAllRanges()
        selection.addRange(range)
      }
      if (!correctionFieldMatches(target, false) || fullCorrectionText(target) !== before) return false
      // Native insertText supports an ordinary undo transaction. There is no
      // alternate setter/DOM mutation after failure or a partial host edit.
      let nativeOk = false
      if (IS_FIREFOX && target.kind === 'ce') {
        // Firefox turns a plain space after insertText into U+00A0. Include the
        // following same-node space in one native insertHTML transaction.
        const last = rawCharAt(el, issue.end - 1)
        const next = rawCharAt(el, issue.end)
        if (last && next && next.node === last.node && next.char === ' ' && next.offset === last.offset + 1) {
          const { map } = extractEditable(el)
          const wide = rangeFromMap(map, issue.start, issue.end + 1)
          if (wide && wide.startContainer === wide.endContainer && wide.startContainer?.nodeType === 3) {
            const selection = window.getSelection()
            selection.removeAllRanges()
            selection.addRange(wide)
            nativeOk = document.execCommand('insertHTML', false, escapeHtmlText(issue.replacement) + ' ')
          } else {
            nativeOk = document.execCommand('insertText', false, issue.replacement)
          }
        } else {
          nativeOk = document.execCommand('insertText', false, issue.replacement)
        }
      } else {
        nativeOk = document.execCommand('insertText', false, issue.replacement)
      }
      // Hosts can synchronously or asynchronously reject controlled-field input.
      await new Promise((resolve) => setTimeout(resolve, 0))
      const expectedText = target.kind === 'ce' && IS_FIREFOX && nativeOk &&
        before.slice(issue.end, issue.end + 1) === ' ' && issue.end > issue.start
        ? before.slice(0, issue.start) + issue.replacement + ' ' + before.slice(issue.end + 1)
        : expected
      return active === target && fullCorrectionText(target) === expectedText
    } catch {
      return false
    }
  }

  async function performCorrection(target, snapshot, issue, count, category) {
    if (correctionBusy) return false
    correctionBusy = true
    correctionSequence++
    correctionError = ''
    try {
      const ok = await applyIssue(issue, target, snapshot)
      if (active !== target) return false
      if (ok) safeSend({ type: 'pc-fix-accepted', count, category })
      else if (!correctionError) correctionError = 'Could not safely change this text. Pencraft will check it again.'
      hoverIssueId = null
      cancelTimers()
      checkSeq++
      aiIssues = []
      coreIssues = []
      issues = []
      aiText = ''
      currentText = readText()
      rebuildIssues()
      scheduleOffline(currentText, 260)
      return ok
    } finally {
      correctionBusy = false
    }
  }

  function rejectStaleCorrection(target) {
    if (active === target && !correctionBusy) {
      correctionError = 'This suggestion changed. Review the current suggestions before trying again.'
      scheduleRender()
    }
    return false
  }

  function sameCorrection(issue, candidate) {
    return candidate.id === issue.id && candidate.start === issue.start && candidate.end === issue.end &&
      candidate.original === issue.original && candidate.replacement === issue.replacement &&
      candidate.category === issue.category && candidate.source === issue.source
  }

  async function acceptIssue(issue, target, snapshot) {
    if (!correctionFieldMatches(target) || currentText !== snapshot ||
        !issues.some((item) => sameCorrection(issue, item))) return rejectStaleCorrection(target)
    return performCorrection(target, snapshot, issue, 1, issue.category)
  }

  /* Sentence fix-all: hover highlights every fix in the sentence. */
  const ABBREVIATIONS = new Set(['mr','mrs','ms','dr','prof','sr','jr','st','vs','etc','e.g','i.e','a.m','p.m','u.s','u.k','approx','dept','fig','no','vol','pp','al'])
  function sentenceSpans(text) {
    const spans = []
    let start = 0
    const boundary = /[.!?…]+["'”’)\]]*(?=\s|$)/g
    let match
    while ((match = boundary.exec(text)) !== null) {
      const end = match.index + match[0].length
      const word = (text.slice(start, match.index).match(/([A-Za-z][A-Za-z.]*)$/) || [])[1] || ''
      const bare = word.replace(/\.$/, '').toLowerCase()
      if (ABBREVIATIONS.has(bare) || /^[A-Z]$/.test(word)) {
        const next = text.slice(end).match(/^\s+([A-Z])/)
        if (!(['etc','a.m','p.m','u.s','u.k'].includes(bare) && next)) continue
      }
      spans.push({ start, end })
      start = end
      while (start < text.length && /[ \t]/.test(text[start])) start++
    }
    const out = []
    for (const span of [...spans, { start, end: text.length }]) {
      let cursor = span.start
      for (let i = span.start; i < span.end; i++) {
        if (text[i] === '\n') { if (i > cursor) out.push({ start: cursor, end: i }); cursor = i + 1 }
      }
      if (span.end > cursor) out.push({ start: cursor, end: span.end })
    }
    return out.filter((span) => text.slice(span.start, span.end).trim().length > 0)
  }
  function sentenceGroup(issue) {
    const spans = sentenceSpans(currentText)
    const span = spans.find((s) => issue.start >= s.start && issue.start < s.end)
      || spans.find((s) => issue.end > s.start && issue.end <= s.end)
      || { start: 0, end: currentText.length }
    const inside = issues
      .filter((item) => item.start >= span.start && item.end <= span.end)
      .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
    const picked = []
    let covered = -1
    for (const item of inside) {
      if (item.start < covered) continue
      picked.push(item)
      covered = Math.max(covered, item.end)
    }
    return { span, issues: picked }
  }
  async function acceptSentence(issue, target, snapshot, displayed) {
    if (!correctionFieldMatches(target) || currentText !== snapshot ||
        !issues.some((item) => sameCorrection(issue, item))) return rejectStaleCorrection(target)
    const { span, issues: group } = sentenceGroup(issue)
    // Apply exactly what the button displayed. Never include suggestions that
    // arrived while the pointer was held or after a check completed.
    if (!displayed || displayed.span.start !== span.start || displayed.span.end !== span.end ||
        displayed.issues.length !== group.length || group.length <= 1 ||
        !group.every((item, index) => sameCorrection(displayed.issues[index], item) &&
          snapshot.slice(item.start, item.end) === item.original)) return rejectStaleCorrection(target)
    const original = snapshot.slice(span.start, span.end)
    let replacement = original
    for (const item of [...group].sort((a, b) => b.start - a.start)) {
      replacement = replacement.slice(0, item.start - span.start) + item.replacement + replacement.slice(item.end - span.start)
    }
    return performCorrection(target, snapshot, { start: span.start, end: span.end, original, replacement }, group.length, issue.category)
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

  /* ------------------------------ Snippets & tone ------------------------------ */

  function removePicker() {
    if (pickerEl) {
      pickerEl.remove()
      pickerEl = null
    }
  }

  function openSnippetPicker() {
    if (!active || active.kind !== 'input' || snippets.length === 0) return false
    const el = active.el
    let caret = -1
    try {
      caret = typeof el.selectionStart === 'number' ? el.selectionStart : -1
    } catch {
      caret = -1
    }
    if (caret < 1) return false
    const before = String(el.value || '').slice(0, caret)
    if (!/[\\]$/.test(before)) return false
    const prior = before.slice(0, -1)
    if (prior && !/\s/.test(prior.slice(-1))) return false
    expanding = true
    const removed = replaceInputRange(el, caret - 1, caret, '')
    expanding = false
    const at = removed ? caret - 1 : caret
    snippetPicker = { at }
    snippetFilter = ''
    snippetIndex = 0
    panelOpen = false
    currentText = readText()
    ensureUi()
    removePicker()
    pickerEl = buildPicker()
    ui.shadow.appendChild(pickerEl)
    scheduleRender()
    return true
  }

  function closeSnippetPicker(refocus, restoreBackslash = false) {
    const picker = snippetPicker
    snippetPicker = null
    snippetFilter = ''
    snippetIndex = 0
    removePicker()
    if (restoreBackslash && picker && active && active.kind === 'input') {
      // Escape cancels the picker and puts the typed backslash back.
      expanding = true
      try {
        replaceInputRange(active.el, picker.at, picker.at, '\\')
      } catch {
        // ignore
      }
      expanding = false
      currentText = readText()
    }
    if (refocus && active && active.kind === 'input') {
      try {
        active.el.focus({ preventScroll: true })
      } catch {
        // ignore
      }
    }
    scheduleRender()
  }

  function insertSnippet(snippet) {
    const picker = snippetPicker
    snippetPicker = null
    snippetFilter = ''
    snippetIndex = 0
    removePicker()
    if (!active || !picker || active.kind !== 'input' || !snippet) {
      scheduleRender()
      return
    }
    const max = String(active.el.value || '').length
    const at = Math.max(0, Math.min(picker.at, max))
    expanding = true
    const ok = replaceInputRange(active.el, at, at, snippet.expansion)
    expanding = false
    if (ok) {
      const next = readText()
      if (next !== currentText) textChanged(next)
      else scheduleRender()
    } else {
      scheduleRender()
    }
  }

  function maybeAutoExpand(event) {
    if (!active || active.kind !== 'input') return
    if (event.inputType !== 'insertText' || typeof event.data !== 'string' || event.data.length !== 1) return
    if (!/[A-Za-z0-9]$/.test(event.data)) return
    const el = active.el
    let caret = -1
    try {
      caret = typeof el.selectionStart === 'number' ? el.selectionStart : -1
    } catch {
      caret = -1
    }
    if (caret < 1) return
    const before = String(el.value || '').slice(0, caret)
    const match = /(?:^|\s)([;/#.@]\S{1,31})$/.exec(before)
    if (!match) return
    const token = match[1]
    const snippet = snippets.find((item) => item.trigger === token)
    if (!snippet) return
    expanding = true
    const ok = replaceInputRange(el, caret - token.length, caret, snippet.expansion)
    expanding = false
    if (ok) {
      const next = readText()
      if (next !== currentText) textChanged(next)
    }
  }

  function buildPicker() {
    const wrap = h('div', 'picker')
    wrap.setAttribute('role', 'dialog')
    wrap.setAttribute('aria-label', 'Insert a snippet')
    wrap.addEventListener('mousedown', prevent)
    const search = document.createElement('input')
    search.type = 'text'
    search.placeholder = 'Find a snippet\u2026'
    search.value = snippetFilter
    search.setAttribute('aria-label', 'Filter snippets')
    const list = h('div', 'picker-list')
    const filtered = () => {
      const q = snippetFilter.trim().toLowerCase()
      if (!q) return snippets
      return snippets.filter((item) => `${item.trigger} ${item.expansion}`.toLowerCase().includes(q))
    }
    const draw = () => {
      list.textContent = ''
      const items = filtered()
      if (snippetIndex >= items.length) snippetIndex = Math.max(0, items.length - 1)
      if (items.length === 0) {
        list.appendChild(h('div', 'picker-empty', 'No matching snippets'))
        return
      }
      items.forEach((item, index) => {
        const row = h('button', `picker-item${index === snippetIndex ? ' on' : ''}`)
        row.type = 'button'
        row.appendChild(h('span', 'picker-trigger', `\\${item.trigger}`))
        const preview = item.expansion.length > 64 ? `${item.expansion.slice(0, 64)}\u2026` : item.expansion
        row.appendChild(h('span', 'picker-preview', preview))
        row.addEventListener('mousedown', prevent)
        row.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          insertSnippet(item)
        })
        list.appendChild(row)
      })
    }
    search.addEventListener('input', () => {
      snippetFilter = search.value
      snippetIndex = 0
      draw()
    })
    search.addEventListener('keydown', (event) => {
      const items = filtered()
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeSnippetPicker(true, true)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        if (items.length) {
          snippetIndex = (snippetIndex + 1) % items.length
          draw()
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        if (items.length) {
          snippetIndex = (snippetIndex - 1 + items.length) % items.length
          draw()
        }
      } else if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        const item = items[snippetIndex]
        if (item) insertSnippet(item)
      }
    })
    wrap.append(search, list)
    draw()
    let tries = 0
    const focusSearch = () => {
      try {
        search.focus({ preventScroll: true })
      } catch {
        // ignore
      }
      if (document.activeElement !== host && tries < 4) {
        tries += 1
        setTimeout(focusSearch, 40)
      }
    }
    setTimeout(focusSearch, 0)
    return wrap
  }

  function placePicker(picker, control) {
    picker.style.left = '0px'
    picker.style.top = '0px'
    picker.style.visibility = 'hidden'
    const width = picker.offsetWidth || 300
    const height = picker.offsetHeight || 180
    const x = clamp(control.left, 8, Math.max(8, window.innerWidth - width - 8))
    let y = control.bottom - height - 8
    if (y < 8) y = control.top + 8
    y = clamp(y, 8, Math.max(8, window.innerHeight - height - 8))
    picker.style.left = `${Math.round(x)}px`
    picker.style.top = `${Math.round(y)}px`
    picker.style.visibility = 'visible'
  }

  /* ------------------------------- UI build ------------------------------- */

  function readRect(node) {
    const rect = node.getBoundingClientRect()
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
  }

  function buildActions(issue, errNode) {
    const target = active
    const snapshot = currentText
    const actions = h('div', 'actions')
    if (correctionError) {
      errNode.textContent = correctionError
      errNode.style.display = 'block'
    }
    const accept = h('button', 'btn primary', 'Accept')
    accept.type = 'button'
    accept.addEventListener('pointerdown', beginActionPress)
    accept.addEventListener('mousedown', prevent)
    accept.addEventListener('click', async (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (!(await acceptIssue(issue, target, snapshot))) {
        errNode.textContent = correctionError || 'Could not change the text in this field.'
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
    actions.append(accept)
    const sentence = sentenceGroup(issue)
    const displayedSentence = { span: { ...sentence.span }, issues: sentence.issues.map((item) => ({ ...item })) }
    const group = displayedSentence.issues
    if (group.length > 1) {
      const fixAll = h('button', 'btn primary', `Fix sentence (${group.length})`)
      fixAll.type = 'button'
      fixAll.addEventListener('pointerdown', beginActionPress)
      fixAll.addEventListener('mousedown', prevent)
      fixAll.addEventListener('click', async (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!(await acceptSentence(issue, target, snapshot, displayedSentence))) {
          errNode.textContent = correctionError || 'Could not change the text in this field.'
          errNode.style.display = 'block'
        }
      })
      actions.append(fixAll)
    }
    actions.append(dismiss)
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
    const group = sentenceGroup(issue).issues
    const parts = [chips, change, note]
    if (group.length > 1) {
      const summary = h('div', 'sentence-summary')
      summary.append(h('strong', '', `${group.length} fixes in this sentence`))
      summary.append(h('span', '', group.map((item) => `${item.original} \u2192 ${item.replacement || 'remove'}`).join(' \u00b7 ')))
      parts.push(summary)
    }
    parts.push(buildActions(issue, errNode))
    return parts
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
    if (aiFallback) head.append(h('span', 'tag', aiFallback))
    if (showTone && tone && tone.confidence >= 0.35 && tone.key !== 'neutral') {
      head.append(h('span', 'chip tone-chip', `${TONE_EMOJI[tone.key] || ''} ${tone.label || tone.key}`))
    }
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

  /* ---------------- Collision-aware floating badge placement ----------------
   * Keep in sync with desktop/shared/badge-placement.js. The badge anchors
   * beside, above or below the field, never inside it. Nearby send/voice and
   * toolbar controls are obstacles, and hover controls are reserved on the
   * outward side. Returns null when no safe space exists (the badge is hidden).
   */
  const BADGE_GAP = 8
  const BADGE_STEP = 8
  const BADGE_SIDES = ['right', 'left', 'below', 'above']
  const BADGE_PADS = {
    right: { left: 0, top: 0, right: 66, bottom: 0 },
    left: { left: 66, top: 0, right: 0, bottom: 0 },
    above: { left: 0, top: 36, right: 30, bottom: 0 },
    below: { left: 0, top: 0, right: 30, bottom: 36 },
  }

  function rectsHit(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  }

  function expandRect(rect, pad) {
    const left = pad && pad.left ? pad.left : 0
    const top = pad && pad.top ? pad.top : 0
    const right = pad && pad.right ? pad.right : 0
    const bottom = pad && pad.bottom ? pad.bottom : 0
    return { x: rect.x - left, y: rect.y - top, width: rect.width + left + right, height: rect.height + top + bottom }
  }

  function scanBadgeValues(start, end, step) {
    const out = []
    if (start === end) return [start]
    if (start < end) {
      for (let value = start; value < end; value += step) out.push(value)
      out.push(end)
    } else {
      for (let value = start; value > end; value -= step) out.push(value)
      out.push(end)
    }
    return [...new Set(out)]
  }

  function badgeWindowAt(field, size, x, y, pad, obstacles) {
    const viewport = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }
    const tile = { x, y, width: size.width, height: size.height }
    const win = expandRect(tile, pad)
    if (win.x < viewport.x + PEN_EDGE || win.y < viewport.y + PEN_EDGE ||
        win.x + win.width > viewport.x + viewport.width - PEN_EDGE ||
        win.y + win.height > viewport.y + viewport.height - PEN_EDGE) return null
    if (rectsHit(win, field)) return null
    for (const obstacle of obstacles) {
      const padded = expandRect(obstacle, { left: 4, top: 4, right: 4, bottom: 4 })
      if (rectsHit(win, padded)) return null
    }
    return { x, y, width: size.width, height: size.height, window: win, pad: pad || {} }
  }

  function badgePlacementAt(field, size, x, y, pad, obstacles) {
    return badgeWindowAt(field, size, x, y, pad, obstacles)
  }

  function placeBadgeOutsideField(field, size, obstacles, padsForSide = BADGE_PADS) {
    for (const side of BADGE_SIDES) {
      if (padsForSide && !padsForSide[side]) continue
      const pad = padsForSide ? padsForSide[side] : null
      const positions = []
      if (side === 'right' || side === 'left') {
        const x = side === 'right' ? field.x + field.width + BADGE_GAP : field.x - BADGE_GAP - size.width
        for (const y of scanBadgeValues(field.y + field.height - size.height, field.y, BADGE_STEP)) positions.push({ x, y })
      } else {
        const y = side === 'below' ? field.y + field.height + BADGE_GAP : field.y - BADGE_GAP - size.height
        for (const x of scanBadgeValues(field.x, field.x + field.width - size.width, BADGE_STEP)) positions.push({ x, y })
      }
      for (const pos of positions) {
        const placed = badgePlacementAt(field, size, pos.x, pos.y, pad, obstacles)
        if (placed) return { ...placed, side, pad }
      }
    }
    return null
  }

  // Buttons and toolbar controls in the composer neighbourhood are obstacles:
  // the badge must never cover send, voice, attach or similar controls.
  function collectComposerObstacles(el, control) {
    const obstacles = []
    const seen = new Set()
    const field = { x: control.left, y: control.top, width: control.width, height: control.height }
    const nearField = (r) => (
      r.x < field.x + field.width + 88 && r.x + r.width > field.x - 88 &&
      r.y < field.y + field.height + 88 && r.y + r.height > field.y - 88
    )
    const add = (node) => {
      if (!node || node === el || el.contains(node) || node.contains(el) || seen.has(node)) return
      if (host && (node === host || host.contains(node))) return
      const r = node.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      if (r.right < 0 || r.bottom < 0 || r.left > window.innerWidth || r.top > window.innerHeight) return
      const rect = rectFromClient(r)
      if (!nearField(rect)) return
      seen.add(node)
      obstacles.push(rect)
    }
    const selector = 'button, [role="button"], input[type="submit"], input[type="button"], [role="combobox"]'
    let node = el.parentElement
    for (let depth = 0; depth < 6 && node && node !== document.body && node !== document.documentElement; depth += 1, node = node.parentElement) {
      const box = node.getBoundingClientRect()
      if (box.width < 2 || box.height < 2) continue
      if (box.width * box.height > Math.max(1200000, control.width * control.height * 12)) break
      for (const controlNode of node.querySelectorAll(selector)) add(controlNode)
    }
    for (const controlNode of el.querySelectorAll(selector)) add(controlNode)
    return obstacles
  }

  function rectFromClient(r) {
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  }

  function computeBadgePlacement(el, control) {
    const field = rectFromClient(control)
    const size = { width: PEN_SIZE, height: PEN_SIZE }
    const obstacles = collectComposerObstacles(el, control)
    activeObstacles = obstacles
    const auto = placeBadgeOutsideField(field, size, obstacles)
    if (!auto) return null
    const off = bubbleOffsets[SITE] || { dx: 0, dy: 0 }
    if (off.dx || off.dy) {
      const moved = badgePlacementAt(field, size, auto.x + off.dx, auto.y + off.dy, auto.pad, obstacles)
      if (moved) return { ...moved, side: auto.side, autoX: auto.x, autoY: auto.y, field, obstacles }
    }
    return { ...auto, autoX: auto.x, autoY: auto.y, field, obstacles }
  }

  function saveBubblePrefs(prefs) {
    try {
      chrome.storage.local.set(prefs)
    } catch {
      // Extension context invalidated.
    }
  }

  function loadBubblePrefs() {
    try {
      chrome.storage.local.get(['pcBubble', 'pcOffSites'], (data) => {
        if (chrome.runtime.lastError || !data) return
        if (data.pcBubble && typeof data.pcBubble === 'object') bubbleOffsets = data.pcBubble
        if (Array.isArray(data.pcOffSites)) offSites = data.pcOffSites.filter((item) => typeof item === 'string')
        siteOff = offSites.includes(SITE)
        sitePrefsReady = true
        syncFocus()
      })
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return
        if (changes.pcOffSites) {
          offSites = Array.isArray(changes.pcOffSites.newValue) ? changes.pcOffSites.newValue : []
          siteOff = offSites.includes(SITE)
          if (siteOff) deactivate()
          else syncFocus()
          scheduleRender()
        }
        if (changes.pcBubble && changes.pcBubble.newValue && !drag) {
          bubbleOffsets = changes.pcBubble.newValue
          scheduleRender()
        }
      })
    } catch {
      // Storage is optional.
    }
  }

  function turnOffSite() {
    if (!offSites.includes(SITE)) offSites = [...offSites, SITE]
    siteOff = true
    menuOpen = false
    deactivate()
    saveBubblePrefs({ pcOffSites: offSites })
    scheduleRender()
  }

  function saveSelection() {
    savedSel = null
    if (!active) return
    const el = active.el
    try {
      if (active.kind === 'input') {
        savedSel = { kind: 'input', start: el.selectionStart ?? String(el.value || '').length, end: el.selectionEnd ?? String(el.value || '').length }
      } else {
        const sel = window.getSelection()
        if (sel && sel.rangeCount && el.contains(sel.getRangeAt(0).commonAncestorContainer)) savedSel = { kind: 'ce', range: sel.getRangeAt(0).cloneRange() }
      }
    } catch {
      savedSel = null
    }
  }

  function insertDraft(text, mode) {
    if (!active || !text) return false
    const el = active.el
    try {
      if (active.kind === 'input') {
        const len = String(el.value || '').length
        if (mode === 'replace') return replaceInputRange(el, 0, len, text)
        const start = savedSel && savedSel.kind === 'input' ? Math.min(savedSel.start, len) : len
        const end = savedSel && savedSel.kind === 'input' ? Math.min(savedSel.end, len) : len
        return replaceInputRange(el, start, end, text)
      }
      el.focus({ preventScroll: true })
      const selection = window.getSelection()
      if (!selection) return false
      let range
      if (mode === 'replace') {
        range = document.createRange()
        range.selectNodeContents(el)
      } else if (savedSel && savedSel.kind === 'ce' && el.contains(savedSel.range.commonAncestorContainer)) {
        range = savedSel.range
      } else {
        range = document.createRange()
        range.selectNodeContents(el)
        range.collapse(false)
      }
      selection.removeAllRanges()
      selection.addRange(range)
      let ok = false
      try {
        ok = document.execCommand('insertText', false, text)
      } catch {
        ok = false
      }
      if (!ok) {
        const working = selection.getRangeAt(0)
        working.deleteContents()
        working.insertNode(document.createTextNode(text))
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
      }
      return true
    } catch {
      return false
    }
  }

  /* ------------------------------ Assist card ------------------------------ */

  function buildAssist() {
    const card = h('div', 'assist')
    card.setAttribute('role', 'dialog')
    card.setAttribute('aria-label', 'Pencraft')
    card.addEventListener('mousedown', (event) => {
      const t = event.composedPath()[0]
      if (t instanceof Element && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return
      prevent(event)
    })
    const head = h('div', 'a-head')
    const logo = h('span', 'a-logo')
    logo.innerHTML = PEN_SVG
    const close = h('button', 'x', '\u00d7')
    close.type = 'button'
    close.setAttribute('aria-label', 'Close')
    close.addEventListener('click', (event) => {
      prevent(event)
      closeAssist()
    })
    head.append(logo, h('span', 'a-title', 'Pencraft'), close)
    const body = h('div', 'a-body')
    const review = h('div', 'a-sec')
    const reviewHead = h('div', 'a-sec-head')
    const reviewCount = h('span', 'a-count', '0')
    reviewHead.append(h('span', '', 'Review suggestions'), reviewCount)
    const list = h('div', 'a-list')
    review.append(reviewHead, list)
    const write = h('div', 'a-sec')
    const writeHead = h('div', 'a-sec-head', 'Write with AI')
    const chips = h('div', 'a-chips')
    for (const [label, ask] of QUICK) {
      const chip = h('button', 'a-chip', label)
      chip.type = 'button'
      chip.addEventListener('click', (event) => {
        prevent(event)
        void runWrite(ask)
      })
      chips.append(chip)
    }
    const askBox = h('div', 'a-ask')
    const input = document.createElement('textarea')
    input.rows = 2
    input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        void runWrite(input.value)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        closeAssist(true)
      }
    })
    input.addEventListener('keyup', (event) => event.stopPropagation())
    input.addEventListener('input', (event) => {
      event.stopPropagation()
      send.disabled = !input.value.trim() || writeBusy
    })
    const send = h('button', 'a-send', '\u2191')
    send.type = 'button'
    send.disabled = true
    send.setAttribute('aria-label', 'Write')
    send.addEventListener('click', (event) => {
      prevent(event)
      void runWrite(input.value)
    })
    askBox.append(input, send)
    const status = h('div', 'a-status')
    const draft = h('div', 'a-draft')
    const draftTextEl = h('div', 'a-draft-text')
    const draftActions = h('div', 'actions')
    draft.append(h('div', 'a-draft-label', 'Preview'), draftTextEl, draftActions)
    const err = h('div', 'a-err')
    write.append(writeHead, chips, askBox, status, draft, err)
    body.append(review, write)
    card.append(head, body)
    assistEl = card
    assistParts = { reviewCount, list, writeHead, chips, input, send, status, draft, draftTextEl, draftActions, err }
    return card
  }

  function openAssist() {
    if (!assistEl) return
    draftText = ''
    writeError = ''
    assistParts.input.value = ''
    assistParts.send.disabled = true
    panelOpen = true
    updateAssist()
    scheduleRender()
  }

  function closeAssist(refocus) {
    writeSeq++
    writeBusy = false
    panelOpen = false
    if (assistEl) assistEl.classList.remove('open')
    if (refocus && active && active.el.isConnected) {
      try {
        active.el.focus({ preventScroll: true })
      } catch {
        // ignore
      }
    }
    scheduleRender()
  }

  function updateAssist() {
    if (!assistEl || !assistParts || actionPress !== null) return
    const p = assistParts
    // Rebuilding the list must not drop keyboard focus inside the panel.
    const focusedInList = ui?.shadow?.activeElement
    let restoreFocus = null
    if (focusedInList instanceof Element && p.list.contains(focusedInList)) {
      const row = focusedInList.closest('.row')
      restoreFocus = {
        rowIndex: row ? Array.from(p.list.children).indexOf(row) : -1,
        label: (focusedInList.textContent || '').trim(),
      }
    }
    const hasText = Boolean(currentText.trim())
    p.reviewCount.textContent = String(issues.length)
    p.reviewCount.className = `a-count${issues.length ? ' on' : ''}`
    p.list.textContent = ''
    if (!bridgeConnected) {
      p.list.append(h('div', 'empty', 'Open the Pencraft app on this PC to check and write here.'))
    } else if (issues.length === 0) {
      const checking = offlinePending || aiPending
      p.list.append(h('div', 'empty', checking ? 'Checking your text\u2026' : hasText ? 'No suggestions right now.' : 'Start typing and suggestions show up here.'))
    } else {
      for (const issue of issues) {
        const row = h('div', 'row')
        const err = h('div', 'err')
        err.style.display = 'none'
        row.append(...buildIssueContent(issue, err), err)
        p.list.append(row)
      }
    }
    if (restoreFocus) {
      const row = restoreFocus.rowIndex >= 0 ? p.list.children[restoreFocus.rowIndex] : null
      const pool = row ? Array.from(row.querySelectorAll('button')) : Array.from(p.list.querySelectorAll('button'))
      const target = pool.find((button) => (button.textContent || '').trim() === restoreFocus.label)
      if (target) {
        try {
          target.focus({ preventScroll: true })
        } catch {
          // ignore
        }
      }
    }
    p.writeHead.textContent = hasText ? 'Rewrite with AI' : 'Write with AI'
    p.chips.style.display = hasText ? 'flex' : 'none'
    p.input.placeholder = hasText ? 'Tell Pencraft what to change, e.g. "make it shorter"' : 'Tell Pencraft what to write, e.g. "a polite reply declining the meeting"'
    p.input.disabled = !bridgeConnected
    p.status.textContent = writeBusy ? 'Writing\u2026' : ''
    p.status.style.display = writeBusy ? 'block' : 'none'
    p.err.textContent = writeError
    p.err.style.display = writeError ? 'block' : 'none'
    p.draft.style.display = draftText ? 'block' : 'none'
    p.draftTextEl.textContent = draftText
    p.draftActions.textContent = ''
    if (draftText) {
      const mk = (label, cls, fn) => {
        const b = h('button', `btn${cls ? ' ' + cls : ''}`, label)
        b.type = 'button'
        b.disabled = writeBusy
        b.addEventListener('mousedown', prevent)
        b.addEventListener('click', (event) => {
          prevent(event)
          fn()
        })
        p.draftActions.append(b)
      }
      const finish = (mode) => {
        if (insertDraft(draftText, mode)) {
          draftText = ''
          closeAssist()
          const next = readText()
          if (next !== currentText) textChanged(next)
        } else {
          writeError = 'Could not insert the text in this field. Use Copy and paste it.'
          updateAssist()
        }
      }
      if (hasText) {
        mk('Replace text', 'primary', () => finish('replace'))
        mk('Insert at cursor', '', () => finish('insert'))
      } else {
        mk('Insert', 'primary', () => finish('insert'))
      }
      mk('Copy', '', () => {
        try {
          void navigator.clipboard.writeText(draftText)
        } catch {
          // ignore
        }
      })
      mk('Try again', '', () => void runWrite(lastAsk))
    }
  }

  async function runWrite(rawAsk) {
    const ask = String(rawAsk || '').trim()
    if (!ask || writeBusy || !active || siteOff) return
    if (!bridgeConnected) {
      writeError = 'Open the Pencraft app on this PC first.'
      updateAssist()
      return
    }
    const seq = ++writeSeq
    const target = active.el
    writeBusy = true
    writeError = ''
    lastAsk = ask
    updateAssist()
    const text = currentText
    const instruction = text.trim()
      ? `${ask}\n\nReturn only the finished text that should go in the text box, with no notes or quotes.`
      : `${ask}\n\nThe text box is empty. Write the text that should go in it. Return only that text, with no notes or quotes.`
    const result = await request('pc-write', { instruction, text }, 90000)
    if (seq !== writeSeq || !panelOpen || siteOff || active?.el !== target) return
    writeBusy = false
    if (result && !result.error && typeof result.text === 'string' && result.text.trim()) {
      draftText = result.text.trim()
    } else {
      writeError = result && result.error === 'timeout' ? 'The AI took too long. Try again.' : (result && result.error) || 'The AI did not answer.'
    }
    updateAssist()
  }

  function placeAssist(control, pillX, pillY) {
    if (!assistEl) return
    if (!panelOpen) {
      assistEl.classList.remove('open')
      return
    }
    assistEl.classList.add('open')
    const width = assistEl.offsetWidth || 360
    const height = assistEl.offsetHeight || 300
    const x = clamp(pillX + 32 - width, 8, Math.max(8, window.innerWidth - width - 8))
    let y = pillY - height - 8
    if (y < 8) y = Math.min(pillY + 40, Math.max(8, window.innerHeight - height - 8))
    y = clamp(y, 8, Math.max(8, window.innerHeight - height - 8))
    assistEl.style.left = `${Math.round(x)}px`
    assistEl.style.top = `${Math.round(y)}px`
  }

  function ensureBubble() {
    if (bubbleWrap) return
    const wrap = h('div', 'bwrap')
    const ctls = h('div', 'bctls')
    const power = h('button', 'bctl')
    power.type = 'button'
    power.innerHTML = POWER_SVG
    power.title = `Turn off on ${SITE}`
    power.setAttribute('aria-label', power.title)
    power.addEventListener('mousedown', prevent)
    power.addEventListener('click', (event) => {
      prevent(event)
      turnOffSite()
    })
    const gear = h('button', 'bctl')
    gear.type = 'button'
    gear.innerHTML = GEAR_SVG
    gear.title = 'Options'
    gear.setAttribute('aria-label', 'Pencraft options')
    gear.addEventListener('mousedown', prevent)
    gear.addEventListener('click', (event) => {
      prevent(event)
      menuOpen = !menuOpen
      scheduleRender()
    })
    ctls.append(power, gear)
    const tile = h('button', 'btile')
    tile.type = 'button'
    tile.addEventListener('mousedown', prevent)
    tile.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      prevent(event)
      saveSelection()
      const start = bubbleOffsets[SITE] || { dx: 0, dy: 0 }
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: start.dx, dy: start.dy, moved: false, wrap, baseX: bubblePos.x, baseY: bubblePos.y, placement: activePlacement }
      try {
        tile.setPointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    })
    tile.addEventListener('pointermove', (event) => {
      if (!drag || drag.id !== event.pointerId) return
      const mx = event.clientX - drag.x
      const my = event.clientY - drag.y
      if (!drag.moved && Math.abs(mx) + Math.abs(my) < 4) return
      drag.moved = true
      tile.classList.add('dragging')
      const nx = clamp(drag.baseX + mx, 6, Math.max(6, window.innerWidth - 40))
      const ny = clamp(drag.baseY + my, 6, Math.max(6, window.innerHeight - 40))
      // Dragging can never move the badge over the field or a send/voice control.
      if (drag.placement && !badgePlacementAt(drag.placement.field, { width: PEN_SIZE, height: PEN_SIZE }, nx, ny, drag.placement.pad, drag.placement.obstacles)) return
      wrap.style.left = `${Math.round(nx)}px`
      wrap.style.top = `${Math.round(ny)}px`
      drag.nx = nx
      drag.ny = ny
    })
    const endDrag = (event) => {
      if (!drag || drag.id !== event.pointerId) return
      const d = drag
      drag = null
      tile.classList.remove('dragging')
      if (d.moved && typeof d.nx === 'number') {
        const valid = d.placement && badgePlacementAt(d.placement.field, { width: PEN_SIZE, height: PEN_SIZE }, d.nx, d.ny, d.placement.pad, d.placement.obstacles)
        if (valid) {
          bubbleOffsets = { ...bubbleOffsets, [SITE]: { dx: Math.round(d.nx - d.placement.autoX), dy: Math.round(d.ny - d.placement.autoY) } }
          saveBubblePrefs({ pcBubble: bubbleOffsets })
        } else {
          const next = { ...bubbleOffsets }
          delete next[SITE]
          bubbleOffsets = next
          saveBubblePrefs({ pcBubble: bubbleOffsets })
        }
        scheduleRender()
        return
      }
      menuOpen = false
      if (panelOpen) closeAssist(true)
      else openAssist()
    }
    tile.addEventListener('click', (event) => {
      if (event.detail !== 0) return
      prevent(event)
      saveSelection()
      if (panelOpen) closeAssist(true)
      else openAssist()
    })
    tile.addEventListener('pointerup', endDrag)
    tile.addEventListener('pointercancel', (event) => {
      if (drag && drag.id === event.pointerId) drag = null
    })
    wrap.append(tile, ctls)
    bubbleWrap = wrap
    bubbleTile = tile
  }

  // Update the single bubble node in place. Rebuilding the button on every
  // render would drop keyboard focus and end the field session.
  function updateBubble(control, placement) {
    if (!placement) {
      activePlacement = null
      if (bubbleWrap?.isConnected) bubbleWrap.remove()
      return null
    }
    ensureBubble()
    const wrap = bubbleWrap
    const pos = { x: placement.x, y: placement.y }
    bubblePos = pos
    activePlacement = placement
    const tile = bubbleTile
    wrap.classList.remove('ctls-left', 'ctls-right', 'ctls-above', 'ctls-below')
    wrap.classList.add(`ctls-${placement.side}`)
    tile.className = 'btile'
    tile.textContent = ''
    tile.innerHTML = PEN_SVG
    const checking = issues.length === 0 && (offlinePending || aiPending)
    let label
    if (!bridgeConnected) {
      tile.append(h('span', 'bdot'))
      label = 'Pencraft is not connected. Open the Pencraft app.'
    } else if (checkError) {
      tile.append(h('span', 'bdot warn'))
      label = checkError
    } else if (issues.length > 0) {
      tile.append(h('span', 'bcount', issues.length > 99 ? '99+' : String(issues.length)))
      label = `${issues.length} suggestion${issues.length === 1 ? '' : 's'}. Click to review or write with AI.`
    } else {
      if (checking) tile.classList.add('checking')
      label = 'Pencraft. Click to write or rewrite with AI. Drag to move.'
    }
    tile.title = label
    tile.setAttribute('aria-label', label)
    wrap.style.left = `${Math.round(pos.x)}px`
    wrap.style.top = `${Math.round(pos.y)}px`
    if (!wrap.isConnected) ui.shadow.appendChild(wrap)
    return pos
  }

  // Rendering replaces action DOM nodes. Hold their identity across a genuine
  // press/release so checker results and layout ticks cannot swallow the click.
  function beginActionPress(event) {
    if (!event.isPrimary || event.button !== 0 || actionPress !== null) return
    actionPress = event.pointerId
    clearTimeout(actionPressTimer)
    actionPressTimer = setTimeout(() => finishActionPress(), 5000)
  }

  function finishActionPress(event) {
    if (actionPress === null || (event && event.pointerId !== actionPress)) return
    clearTimeout(actionPressTimer)
    actionPressTimer = null
    actionPress = null
    scheduleRender()
  }

  function scheduleRender() {
    if (renderQueued) return
    renderQueued = true
    requestAnimationFrame(() => {
      renderQueued = false
      render()
    })
  }

  function updateCorrectionAlert(pillPos) {
    if (!correctionAlert) return
    const message = active && !siteOff && pillPos && activePlacement ? correctionError : ''
    if (correctionAlert.textContent !== message) correctionAlert.textContent = message
    correctionAlert.hidden = !message
    if (!message) return
    // The alert is secondary to the correction card/panel. It must never cover
    // the field or composer controls: if no safe outside position exists, hide it.
    const width = Math.min(240, Math.max(80, window.innerWidth - 16))
    correctionAlert.style.maxWidth = `${width}px`
    const height = correctionAlert.offsetHeight || 54
    const field = activePlacement.field
    const size = { width, height }
    const obstacles = activeObstacles.concat([activePlacement.window])
    const placed = badgePlacementAt(field, size, pillPos.x + 32 - width, pillPos.y - height - 8, activePlacement.pad, obstacles) ||
      badgePlacementAt(field, size, pillPos.x, pillPos.y + PEN_SIZE + 8, activePlacement.pad, obstacles) ||
      badgePlacementAt(field, size, pillPos.x + 32 - width, pillPos.y + PEN_SIZE + 8, activePlacement.pad, obstacles)
    if (!placed) {
      correctionAlert.hidden = true
      return
    }
    correctionAlert.style.left = `${Math.round(placed.x)}px`
    correctionAlert.style.top = `${Math.round(placed.y)}px`
  }

  function render() {
    if (!ui) return
    // Keep the bubble and action target alive while the user is dragging or
    // holding a correction button. Releasing schedules a fresh render.
    if (drag || actionPress !== null) return
    if (hoverCard && (!active || siteOff || panelOpen || !active.el.isConnected ||
        !issues.some(item => item === hoverCard.issue && item.id === hoverIssueId))) {
      hoverCard.node.remove()
      hoverCard = null
    }
    underlay.textContent = ''
    layer.textContent = ''
    measured.clear()
    if (!active || !active.el || !active.el.isConnected || siteOff) {
      activePlacement = null
      if (bubbleWrap?.isConnected) bubbleWrap.remove()
      if (assistEl) assistEl.classList.remove('open')
      return
    }
    const el = active.el
    const control = el.getBoundingClientRect()
    if (control.width < 4 || control.height < 4 || control.right <= 0 || control.bottom <= 0 || control.left >= window.innerWidth || control.top >= window.innerHeight) {
      hoverCard?.node.remove()
      hoverCard = null
      activePlacement = null
      if (bubbleWrap?.isConnected) bubbleWrap.remove()
      if (assistEl) assistEl.classList.remove('open')
      return
    }

    let ceData = null
    if (active.kind === 'ce') {
      ceData = extractEditable(el)
      // Keep currentText in sync if the page changed the text without an input event.
      const fresh = ceData.text.slice(0, MAX_CHARS)
      if (fresh !== currentText && !offlinePending && !offlineTimer) textChanged(fresh)
    }

    for (const issue of bridgeConnected ? issues : []) {
      const rects =
        active.kind === 'input'
          ? inputRects(el, currentText, issue.start, issue.end)
          : ceRects(ceData.map, issue.start, issue.end, control)
      if (rects.length) measured.set(issue.id, rects)
      for (const rect of rects) {
        const inSentence = hoverIssueId && hoverIssueId !== issue.id
          && sentenceGroup(issues.find((item) => item.id === hoverIssueId) || issue).issues.some((item) => item.id === issue.id)
        const line = h('span', `ul ${issue.category}${hoverIssueId === issue.id ? ' active' : inSentence ? ' sentence' : ''}`)
        line.style.left = `${rect.x}px`
        line.style.top = `${rect.y + rect.height + 1}px`
        line.style.width = `${Math.max(4, rect.width)}px`
        underlay.appendChild(line)
      }
    }

    const placement = computeBadgePlacement(el, control)
    const pillPos = updateBubble(control, placement)
    updateCorrectionAlert(pillPos)
    if (!pillPos) {
      menuOpen = false
      if (panelOpen) closeAssist(false)
    }

    if (menuOpen && pillPos) {
      const menu = h('div', 'bmenu')
      const item = (label, fn) => {
        const b = h('button', '', label)
        b.type = 'button'
        b.addEventListener('mousedown', prevent)
        b.addEventListener('click', (event) => {
          prevent(event)
          fn()
        })
        menu.append(b)
      }
      item(`Turn off on ${SITE}`, turnOffSite)
      if (bubbleOffsets[SITE]) {
        item('Reset bubble position', () => {
          const next = { ...bubbleOffsets }
          delete next[SITE]
          bubbleOffsets = next
          menuOpen = false
          saveBubblePrefs({ pcBubble: bubbleOffsets })
          scheduleRender()
        })
      }
      item('Close menu', () => {
        menuOpen = false
        scheduleRender()
      })
      layer.appendChild(menu)
      const mw = menu.offsetWidth || 210
      const mh = menu.offsetHeight || 90
      menu.style.left = `${Math.round(clamp(pillPos.x + 32 - mw, 6, window.innerWidth - mw - 6))}px`
      let my = pillPos.y - mh - 8
      if (my < 6) my = pillPos.y + 40
      menu.style.top = `${Math.round(my)}px`
    }

    if (showTone && tone && tone.confidence >= 0.35 && tone.key !== 'neutral') {
      const badge = h('div', 'tone-badge')
      badge.append(h('span', '', TONE_EMOJI[tone.key] || ''), h('span', '', tone.label || tone.key))
      badge.title = `Tone: ${tone.label || tone.key} (${Math.round(tone.confidence * 100)}% confidence)`
      layer.appendChild(badge)
      const rect = badge.getBoundingClientRect()
      // The tone badge uses the same outside-field anchors and also avoids the
      // badge window and composer controls; it is hidden when no safe spot exists.
      const toneObstacles = placement ? activeObstacles.concat([placement.window]) : activeObstacles
      const tonePlacement = placeBadgeOutsideField(rectFromClient(control), { width: Math.ceil(rect.width), height: Math.ceil(rect.height) }, toneObstacles, null)
      if (tonePlacement) {
        badge.style.left = `${Math.round(tonePlacement.x)}px`
        badge.style.top = `${Math.round(tonePlacement.y)}px`
      } else {
        badge.remove()
      }
    }

    if (snippetPicker && pickerEl) {
      if (!pickerEl.isConnected) ui.shadow.appendChild(pickerEl)
      placePicker(pickerEl, control)
    }

    const hovered = !panelOpen && hoverIssueId ? issues.find((issue) => issue.id === hoverIssueId) : null
    if (hovered) {
      // Keep the pressed button attached across layout updates until click fires.
      if (!hoverCard) {
        hoverCard = { issue: hovered, node: buildCard(hovered) }
        ui.shadow.appendChild(hoverCard.node)
      }
      const card = hoverCard.node
      const anchor = measured.get(hovered.id)?.[0] || {
        x: control.left,
        y: control.top,
        width: control.width,
        height: control.height,
      }
      placePopup(card, anchor)
    }

    if (panelOpen) updateAssist()
    if (pillPos) placeAssist(control, pillPos.x, pillPos.y)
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
    if (!active || !bridgeConnected || siteOff) return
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
    if (bridgeConnected) safeSend({ type: 'field-focus', active: Boolean(active && document.hasFocus() && active.el.isConnected && active.el.getClientRects().length) })
  }

  // Composer layouts change without input events: ChatGPT grows as lines are
  // typed, and send/voice/attach controls appear or move. Re-measure the badge
  // placement whenever the field, its composer or the page layout changes.
  function clearLayoutObservers() {
    if (layoutResizeObserver) { layoutResizeObserver.disconnect(); layoutResizeObserver = null }
    if (layoutMutationObserver) { layoutMutationObserver.disconnect(); layoutMutationObserver = null }
    if (layoutBodyObserver) { layoutBodyObserver.disconnect(); layoutBodyObserver = null }
    if (layoutTimer) { clearTimeout(layoutTimer); layoutTimer = null }
  }

  function watchLayout(el) {
    clearLayoutObservers()
    if (typeof ResizeObserver === 'function') {
      layoutResizeObserver = new ResizeObserver(() => scheduleRender())
      let node = el
      for (let depth = 0; depth < 4 && node && node !== document.body && node !== document.documentElement; depth += 1, node = node.parentElement) {
        layoutResizeObserver.observe(node)
      }
    }
    const onLayoutChange = () => {
      if (layoutTimer) clearTimeout(layoutTimer)
      layoutTimer = setTimeout(() => {
        layoutTimer = null
        scheduleRender()
      }, 40)
    }
    if (typeof MutationObserver === 'function') {
      let root = el.parentElement
      for (let depth = 0; depth < 3 && root && root !== document.body && root !== document.documentElement; depth += 1) {
        if (!root.parentElement || root.parentElement === document.body || root.parentElement === document.documentElement) break
        root = root.parentElement
      }
      if (root && root !== document.body && root !== document.documentElement) {
        layoutMutationObserver = new MutationObserver(onLayoutChange)
        layoutMutationObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'aria-hidden'] })
        // Alpine/React toggles on the body (full-width or low composer layouts)
        // can move the field; watch body class/style only, never its children.
        if (document.body) {
          layoutBodyObserver = new MutationObserver(onLayoutChange)
          layoutBodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] })
        }
      }
    }
  }

  function activate(hit, force) {
    if (!sitePrefsReady || siteOff || !hit || !hit.el || !hit.el.isConnected) return
    if (active && active.el === hit.el) { watchLayout(hit.el); return }
    if (active) deactivate()
    active = hit
    issues = []
    coreIssues = []
    aiIssues = []
    aiText = ''
    dismissed = new Set()
    hoverIssueId = null
    panelOpen = false
    menuOpen = false
    draftText = ''
    writeError = ''
    currentText = readText()
    ensureUi()
    watchLayout(hit.el)
    sendUrl()
    if (bridgeConnected) {
      scheduleOffline(currentText, force ? 20 : 40)
    }
    scheduleRender()
  }

  function deactivate() {
    if (!active) return
    active = null
    writeSeq++
    correctionSequence++
    writeBusy = false
    drag = null
    menuOpen = false
    savedSel = null
    sendUrl()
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
    clearLayoutObservers()
    activePlacement = null
    activeObstacles = []
    tone = null
    snippetPicker = null
    removePicker()
    snippetFilter = ''
    snippetIndex = 0
    scheduleRender()
  }

  function onBridge(next) {
    if (bridgeConnected === next) return
    bridgeConnected = next
    if (next && sitePrefsReady && !siteOff) void fetchSnippets()
    if (!next && active) {
      closeAssist()
      cancelTimers()
      checkSeq++
      coreIssues = []
      aiIssues = []
      issues = []
      hoverIssueId = null
      panelOpen = false
      tone = null
      snippetPicker = null
      removePicker()
    }
    if (next && active) {
      scheduleOffline(currentText, 30)
      sendUrl()
    }
    scheduleRender()
  }

  function onInputEvent(event) {
    if (event.target === host || siteOff) return
    const target = event.composedPath()[0]
    const hit = editableFromTarget(target)
    if (hit && hit.el !== active?.el) activate(hit, true)
    if (!hit) return
    if (!active) return
    if (!(target === active.el || (active.kind === 'ce' && active.el.contains(target)))) return
    if (!expanding && !correctionBusy && !snippetPicker && active.kind === 'input' && event.inputType === 'insertText' && event.data === '\\') {
      // Refresh snippets first so edits made in Pencraft show up without a reload.
      const target = active
      const pickerSequence = correctionSequence
      const pickerText = currentText
      void (async () => {
        try {
          await fetchSnippets()
        } catch {
          // keep the last list when the bridge is offline
        }
        if (!active || active !== target || active.kind !== 'input' || correctionBusy || correctionSequence !== pickerSequence || currentText !== pickerText) return
        if (openSnippetPicker()) return
        const next = readText()
        if (next !== currentText) textChanged(next)
        else scheduleRender()
      })()
      return
    }
    const text = readText()
    if (text !== currentText) {
      textChanged(text)
    } else {
      scheduleRender()
    }
    if (!correctionBusy && !expanding && !snippetPicker) maybeAutoExpand(event)
  }

  /* -------------------------------- Events -------------------------------- */

  document.addEventListener(
    'focusin',
    (event) => {
      if (event.target === host) return
      const hit = editableFromTarget(event.composedPath()[0])
      if (hit) activate(hit, false)
    },
    true,
  )

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!(event.target instanceof Node)) return
      if (event.target === host) return
      if (snippetPicker) closeSnippetPicker(false)
      // A click in the page closes the assist card and the bubble menu.
      if (panelOpen) closeAssist()
      if (menuOpen) {
        menuOpen = false
        scheduleRender()
      }
      if (hoverIssueId) {
        hoverIssueId = null
        scheduleRender()
      }
      const hit = editableFromTarget(event.composedPath()[0])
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
        const focused = focusedElement()
        if (focused === active.el) return
        if (active.kind === 'ce' && focused instanceof Node && active.el.contains(focused)) return
        if (focused === host || (host && host.shadowRoot && focused instanceof Node && host.shadowRoot.contains(focused))) return
        deactivate()
      }, 0)
    },
    true,
  )

  document.addEventListener('pointerup', (event) => {
    if (event.pointerId === actionPress) setTimeout(() => finishActionPress(event), 0)
  }, true)
  document.addEventListener('pointercancel', (event) => finishActionPress(event), true)
  document.addEventListener('input', onInputEvent, true)
  // Escape closes the snippet picker even before its search box has taken focus.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && host && host.shadowRoot && event.composedPath().includes(host)) {
        const target = event.composedPath()[0]
        // The AI box has its own Escape handler that closes the panel and refocuses the field.
        if (target instanceof Element && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') && assistEl && assistEl.contains(target)) return
        if (panelOpen) {
          event.preventDefault()
          event.stopPropagation()
          closeAssist(true)
        } else if (bubbleWrap && bubbleWrap.contains(target)) {
          event.preventDefault()
          event.stopPropagation()
          if (active && active.el.isConnected) {
            try {
              active.el.focus({ preventScroll: true })
            } catch {
              // ignore
            }
          }
        }
        return
      }
      // Tab from a field with suggestions moves to the bubble instead of
      // jumping to the next field and dropping the suggestions.
      if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey &&
          active && host && issues.length > 0 && bridgeConnected && !panelOpen && !snippetPicker && !menuOpen) {
        const focused = focusedElement()
        const inField = focused === active.el || (active.kind === 'ce' && focused instanceof Node && active.el.contains(focused))
        if (inField && bubbleTile && bubbleWrap?.isConnected) {
          event.preventDefault()
          event.stopPropagation()
          bubbleTile.focus({ preventScroll: true })
        }
        return
      }
      if (!snippetPicker || event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeSnippetPicker(true, true)
    },
    true,
  )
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
    if (msg.type === 'pc-tone-pref') {
      showTone = Boolean(msg.showTone)
      scheduleRender()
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
      if (status) {
        showTone = status.showTone !== false
        if (status.connected) onBridge(true)
      }
    })
  } catch {
    // Extension context invalidated.
  }

  loadBubblePrefs()

  setTimeout(() => {
    const initial = isEditableElement(focusedElement())
    if (initial) activate(initial, true)
  }, 250)

  function syncFocus() {
    if (!sitePrefsReady || siteOff || !document.hasFocus() || document.hidden) {
      deactivate()
      return
    }
    if (host && document.activeElement === host) return
    if (active && !host?.isConnected) ensureUi()
    const hit = isEditableElement(focusedElement())
    if (!hit) return deactivate()
    if (active?.el !== hit.el) activate(hit, true)
    if (!bridgeConnected) {
      try {
        chrome.runtime.sendMessage({ type: 'status' }, status => {
          if (!chrome.runtime.lastError && status) onBridge(Boolean(status.connected))
        })
      } catch { deactivate() }
    } else {
      sendUrl()
      const text = readText()
      if (text !== currentText) textChanged(text)
    }
  }
  window.addEventListener('focus', syncFocus)
  window.addEventListener('blur', () => { if (!document.hasFocus()) deactivate() })
  document.addEventListener('visibilitychange', syncFocus)
  setInterval(syncFocus, 1500)
})()
