// macOS live field client and helper. The heavy lifting lives in two JXA
// scripts that run under /usr/bin/osascript:
//   mac-watch.js    persistent watcher that emits NDJSON events (same names as
//                   the Windows UI Automation sidecar)
//   mac-command.js  one-shot commands (replace_span, copy_selection, paste)
// The watcher needs the Accessibility permission for Pencraft in System
// Settings > Privacy & Security > Accessibility. Underlines are Windows-only;
// macOS shows the floating badge and the review panel.

import { spawn, type ChildProcess } from 'node:child_process'
import { clipboard } from 'electron'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'

import type { HelperResult } from './helper'
import type { LiveFieldClient, UiaRectsResult, UiaReplaceResult } from './uia'

const OSASCRIPT = '/usr/bin/osascript'
const START_TIMEOUT_MS = 12_000

type MacListener = (payload: Record<string, unknown>) => void

interface MacConfig {
  ownPids: number[]
  ignoredProcesses: string[]
  maxTextChars: number
}

export class MacClient implements LiveFieldClient {
  private child: ChildProcess | null = null
  private listeners = new Map<string, Set<MacListener>>()
  private ready: Promise<boolean> | null = null
  private stopped = false
  private restartTimer: NodeJS.Timeout | null = null
  private restartAttempts = 0
  private lastPid = 0
  private lastFieldKey = ''
  private trusted = false
  private readyFinish: ((value: boolean) => void) | null = null
  private config: MacConfig = { ownPids: [], ignoredProcesses: ['Pencraft'], maxTextChars: 20_000 }

  constructor(
    private readonly watchScriptPath: string,
    private readonly commandScriptPath: string,
  ) {}

  get supported(): boolean {
    return process.platform === 'darwin' && existsSync(this.watchScriptPath) && existsSync(OSASCRIPT)
  }

  get running(): boolean {
    return Boolean(this.child && this.child.exitCode === null)
  }

  get accessibilityTrusted(): boolean {
    return this.trusted
  }

  on(event: string, listener: MacListener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set())
    this.listeners.get(event)!.add(listener)
  }

  private emit(event: string, payload: Record<string, unknown>) {
    for (const listener of this.listeners.get(event) ?? []) {
      try {
        listener(payload)
      } catch {
        // Isolate listener errors.
      }
    }
  }

  configure(config: Partial<MacConfig>) {
    if (config.ownPids) this.config.ownPids = [...config.ownPids]
    if (config.ignoredProcesses) this.config.ignoredProcesses = [...config.ignoredProcesses]
    if (config.maxTextChars) this.config.maxTextChars = config.maxTextChars
  }

  start(): Promise<boolean> {
    if (!this.supported) return Promise.resolve(false)
    if (this.ready && this.running) return this.ready
    this.stopped = false
    return this.startProcess()
  }

  private startProcess(): Promise<boolean> {
    this.trusted = false
    this.ready = new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (value: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (this.readyFinish === finish) this.readyFinish = null
        resolve(value)
      }
      this.readyFinish = finish
      const timer = setTimeout(() => finish(this.running), START_TIMEOUT_MS)
      try {
        const child = spawn(OSASCRIPT, ['-l', 'JavaScript', this.watchScriptPath, JSON.stringify(this.config)], {
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        this.child = child
        this.restartAttempts = 0
        child.on('error', () => {
          if (this.child === child) this.child = null
          finish(false)
          this.emit('exit', { reason: 'spawn' })
          this.scheduleRestart()
        })
        child.on('exit', () => {
          if (this.child !== child) return
          this.child = null
          this.lastPid = 0
          this.lastFieldKey = ''
          finish(false)
          this.trusted = false
          this.emit('exit', { reason: 'exit' })
          this.scheduleRestart()
        })
        if (child.stderr) child.stderr.resume()
        if (child.stdout) {
          const rl = createInterface({ input: child.stdout })
          rl.on('line', (line) => this.handleLine(line))
        }
      } catch {
        this.child = null
        finish(false)
        this.scheduleRestart()
      }
    })
    void this.ready.then((ok) => {
      if (!ok) {
        this.ready = null
        this.scheduleRestart()
      }
    })
    return this.ready
  }

  private scheduleRestart() {
    if (this.stopped || this.restartTimer) return
    if (this.restartAttempts >= 8) return
    const delay = Math.min(8000, 700 * 2 ** this.restartAttempts)
    this.restartAttempts += 1
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (this.stopped) return
      this.ready = null
      void this.start().catch(() => undefined)
    }, delay)
    this.restartTimer.unref?.()
  }

  private handleLine(line: string) {
    const text = line.trim()
    if (!text.startsWith('{')) return
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(text) as Record<string, unknown>
    } catch {
      return
    }
    const type = typeof msg.type === 'string' ? msg.type : ''
    if (!type) return
    if (type === 'ready') {
      // The watcher is alive. It is only usable after a permission event says yes.
      this.restartAttempts = 0
      this.readyFinish?.(true)
    }
    if (type === 'permission') {
      this.trusted = msg.trusted === true
      if (this.trusted) this.readyFinish?.(true)
    }
    if ((type === 'focus_changed' || type === 'text_changed' || type === 'rect_changed') && typeof msg.pid === 'number') {
      this.lastPid = msg.pid
    }
    if (type === 'focus_changed') {
      this.lastFieldKey = typeof msg.controlHwnd === 'string' ? msg.controlHwnd : ''
    }
    if (type === 'blur' || type === 'window_hidden') {
      this.lastPid = 0
      this.lastFieldKey = ''
    }
    this.emit(type, msg)
  }

  /** Run a one-shot JXA command from mac-command.js. */
  runCommand(request: Record<string, unknown>, timeoutMs = 8000): Promise<HelperResult> {
    if (!existsSync(this.commandScriptPath)) {
      return Promise.resolve({ ok: false, code: 'missing_helper', error: 'The macOS helper script is missing from this build. Reinstall Pencraft.' })
    }
    return new Promise<HelperResult>((resolve) => {
      let child
      try {
        child = spawn(OSASCRIPT, ['-l', 'JavaScript', this.commandScriptPath, JSON.stringify(request)], {
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        resolve({ ok: false, code: 'spawn_failed', error: `Could not start the macOS helper: ${error instanceof Error ? error.message : 'unknown error'}` })
        return
      }
      let stdout = ''
      let stderr = ''
      let settled = false
      const finish = (value: HelperResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      }
      const timer = setTimeout(() => {
        try {
          child?.kill()
        } catch {
          // ignore
        }
        finish({ ok: false, code: 'timeout', error: 'The macOS helper did not answer in time. Try again.' })
      }, timeoutMs)
      child.stdout?.setEncoding('utf8')
      child.stderr?.setEncoding('utf8')
      child.stdout?.on('data', (chunk: string) => {
        stdout += chunk
      })
      child.stderr?.on('data', (chunk: string) => {
        stderr += chunk
      })
      child.on('error', (error) => {
        finish({ ok: false, code: 'spawn_failed', error: `Could not start the macOS helper: ${error.message}` })
      })
      child.on('close', () => {
        const start = stdout.indexOf('{')
        const end = stdout.lastIndexOf('}')
        if (start !== -1 && end > start) {
          try {
            const parsed = JSON.parse(stdout.slice(start, end + 1)) as HelperResult
            finish(parsed)
            return
          } catch {
            // fall through
          }
        }
        const detail = stderr.trim().replace(/\s+/g, ' ').slice(0, 240)
        finish({
          ok: false,
          code: 'bad_output',
          error: detail ? `The macOS helper failed: ${detail}` : 'The macOS helper returned an unexpected answer.',
        })
      })
    })
  }

  getSpanRects(_spans: Array<{ id: string; start: number; end: number; text?: string }>): Promise<UiaRectsResult> {
    return Promise.resolve({ rects: [], active: true, supportsTextPattern: false })
  }

  replaceSpan(payload: { start: number; end: number; expectedText: string; replacement: string }): Promise<UiaReplaceResult> {
    const request: Record<string, unknown> = { cmd: 'replace_span', pid: this.lastPid, ...payload }
    if (this.lastFieldKey) request.fieldKey = this.lastFieldKey
    return this.runCommand(request, 7000).then((result) => result as UiaReplaceResult)
  }

  refresh() {
    // The watcher polls the frontmost app several times a second.
  }

  dispose() {
    this.stopped = true
    this.lastPid = 0
    this.lastFieldKey = ''
    this.readyFinish?.(false)
    this.readyFinish = null
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    const child = this.child
    this.child = null
    if (child) {
      try {
        child.stdin?.end()
      } catch {
        // ignore
      }
      try {
        child.kill()
      } catch {
        // ignore
      }
    }
    this.ready = null
    this.trusted = false
  }
}

/** Selected-text fallback helper for the shortcut overlay on macOS. */
export class MacHelper {
  constructor(private readonly client: MacClient) {}

  get supported(): boolean {
    return process.platform === 'darwin'
  }

  async run(command: string, payload?: unknown, timeoutMs = 9000): Promise<HelperResult> {
    if (!this.supported) {
      return {
        ok: false,
        code: 'unsupported',
        error: 'Checking selected text works in the Windows and macOS apps. Use the Test area in the main window.',
      }
    }
    const input = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
    try {
      if (command === 'capture') {
        const result = await this.client.runCommand({ cmd: 'copy_selection' }, timeoutMs)
        if (!result.ok) return result
        return { ok: true, hwnd: result.hwnd, text: result.text, clipboardBefore: result.clipboardBefore ?? null }
      }
      if (command === 'replace') {
        const hwnd = typeof input.hwnd === 'string' ? input.hwnd : ''
        const pid = Number(hwnd.replace(/^mac:/, ''))
        const text = typeof input.text === 'string' ? input.text : ''
        const previous = await clipboard.readText()
        clipboard.writeText(text)
        const result = await this.client.runCommand({ cmd: 'paste', pid, selectAll: input.selectAll === true }, timeoutMs)
        try {
          if ((await clipboard.readText()) === text) clipboard.writeText(previous ?? '')
        } catch {
          // ignore clipboard restore failures
        }
        if (!result.ok) return result
        return { ok: true, code: 'replaced' }
      }
      if (command === 'restoreClipboard') {
        try {
          const expected = typeof input.expected === 'string' ? input.expected : ''
          const restore = typeof input.restore === 'string' ? input.restore : ''
          if ((await clipboard.readText()) === expected) clipboard.writeText(restore)
        } catch {
          // ignore
        }
        return { ok: true }
      }
      if (command === 'ping') return { ok: true }
      return { ok: false, code: 'bad_command', error: `Unknown helper command: ${command}` }
    } catch (error) {
      return { ok: false, code: 'helper_error', error: error instanceof Error ? error.message : 'The macOS helper failed.' }
    }
  }
}
