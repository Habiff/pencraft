// Client for the persistent Windows UI Automation sidecar (pencraft-uia.exe).
// It speaks newline-delimited JSON over stdin/stdout. On other platforms the
// client reports itself as unsupported and the app falls back to the shortcut.

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'

import type { LiveRect } from '../shared/types'
import { getActionCid, trace } from './trace'

export interface UiaRectsResult {
  rects: Array<{ id: string; rects: LiveRect[]; mismatch?: boolean }>
  active?: boolean
  supportsTextPattern?: boolean
}

export interface UiaReplaceResult {
  ok: boolean
  via?: string
  text?: string
  code?: string
  error?: string
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
  cmd: string
  cid: string
  sentAt: number
}

type UiaListener = (payload: Record<string, unknown>) => void

/** The parts of a live field client that the LiveSession and main process use. */
export interface LiveFieldClient {
  readonly running: boolean
  on(event: string, listener: UiaListener): void
  getSpanRects(spans: Array<{ id: string; start: number; end: number; text?: string }>): Promise<UiaRectsResult>
  replaceSpan(payload: { start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string; expectedFieldText: string }): Promise<UiaReplaceResult>
  refresh(): void
}

export class UiaClient implements LiveFieldClient {
  private child: ChildProcess | null = null
  private nextId = 1
  private pending = new Map<string, Pending>()
  private listeners = new Map<string, Set<UiaListener>>()
  private ready: Promise<boolean> | null = null
  private stopped = false
  private restartTimer: NodeJS.Timeout | null = null
  private restartAttempts = 0
  private config: { ownPids: number[]; ignoredProcesses: string[] } = { ownPids: [], ignoredProcesses: ['pencraft.exe'] }

  constructor(private readonly exePath: string) {}

  get supported(): boolean {
    return process.platform === 'win32' && existsSync(this.exePath)
  }

  get running(): boolean {
    return Boolean(this.child && this.child.exitCode === null)
  }

  on(event: string, listener: UiaListener) {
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

  configure(config: Partial<{ ownPids: number[]; ignoredProcesses: string[] }>) {
    if (config.ownPids) this.config.ownPids = [...config.ownPids]
    if (config.ignoredProcesses) this.config.ignoredProcesses = [...config.ignoredProcesses]
    if (this.running) {
      this.write({ cmd: 'config', ...this.config })
    }
  }

  start(): Promise<boolean> {
    if (!this.supported) return Promise.resolve(false)
    if (this.ready && this.running) return this.ready
    this.stopped = false
    return this.startProcess()
  }

  private startProcess(): Promise<boolean> {
    this.ready = new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (value: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      }
      const timer = setTimeout(() => finish(this.running), 6000)
      try {
        const child = spawn(this.exePath, [], {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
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
          this.rejectPending('The live helper stopped.')
          finish(false)
          this.emit('exit', { reason: 'exit' })
          this.scheduleRestart()
        })
        if (child.stdin) {
          child.stdin.on('error', () => {
            // Reported through exit.
          })
        }
        if (child.stderr) {
          child.stderr.resume()
        }
        if (child.stdout) {
          const rl = createInterface({ input: child.stdout })
          rl.on('line', (line) => this.handleLine(line))
        }
        this.write({ cmd: 'config', ...this.config })
        this.on('ready', () => finish(true))
      } catch {
        this.child = null
        finish(false)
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

  /** Start the helper again after an unexpected exit so live checking recovers by itself. */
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
    if (!text) return
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(text) as Record<string, unknown>
    } catch {
      return
    }
    const id = typeof msg.id === 'string' ? msg.id : null
    if (id) {
      const entry = this.pending.get(id)
      if (!entry) return
      this.pending.delete(id)
      clearTimeout(entry.timer)
      const result = msg.result as Record<string, unknown> | undefined
      trace('uia', entry.cid, 'response', {
        cmd: entry.cmd, id, ms: Date.now() - entry.sentAt, ok: msg.ok !== false,
        error: typeof msg.error === 'string' ? msg.error : undefined,
        code: typeof msg.code === 'string' ? msg.code : undefined,
        via: result && typeof result.via === 'string' ? result.via : undefined,
        textLen: result && typeof result.text === 'string' ? result.text.length : undefined,
      })
      if (msg.ok === false) {
        const error = typeof msg.error === 'string' ? msg.error : 'The Windows assistant could not do that.'
        entry.reject(Object.assign(new Error(error), { code: msg.code }))
      } else {
        entry.resolve(msg.result)
      }
      return
    }
    const type = typeof msg.type === 'string' ? msg.type : ''
    if (type === 'ready') {
      this.restartAttempts = 0
    }
    if (type) this.emit(type, msg)
  }

  private write(payload: Record<string, unknown>): boolean {
    const child = this.child
    if (!child || !child.stdin || !child.stdin.writable) return false
    try {
      child.stdin.write(`${JSON.stringify(payload)}\n`)
      return true
    } catch {
      return false
    }
  }

  request<T>(cmd: string, payload: Record<string, unknown> = {}, timeoutMs = 4000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.running) {
        reject(new Error('The Windows assistant is not running.'))
        return
      }
      const id = `r${this.nextId++}`
      const cid = typeof payload.cid === 'string' ? payload.cid : getActionCid() || '-'
      const sentAt = Date.now()
      trace('uia', cid, 'request', { cmd, id, timeoutMs, hwnd: typeof payload.hwnd === 'string' ? payload.hwnd : undefined, start: typeof payload.start === 'number' ? payload.start : undefined, end: typeof payload.end === 'number' ? payload.end : undefined })
      const timer = setTimeout(() => {
        this.pending.delete(id)
        trace('uia', cid, 'timeout', { cmd, id, ms: Date.now() - sentAt })
        reject(new Error('The Windows assistant took too long to answer.'))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer, cmd, cid, sentAt })
      if (!this.write({ id, cmd, cid, ...payload })) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(new Error('Could not talk to the Windows assistant.'))
      }
    })
  }

  getSpanRects(spans: Array<{ id: string; start: number; end: number; text?: string }>): Promise<UiaRectsResult> {
    if (!this.running) return Promise.resolve({ rects: [] })
    return this.request<UiaRectsResult>('get_span_rects', { spans }, 2500)
  }

  replaceSpan(payload: { start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string; cid?: string; expectedFieldText: string }): Promise<UiaReplaceResult> {
    if (!this.running) return Promise.resolve({ ok: false, error: 'The Windows assistant is not running.' })
    return this.request<UiaReplaceResult>('replace_span', { ...payload }, 7000).catch((error: unknown) => ({
      ok: false,
      error: error instanceof Error ? error.message : 'Could not replace the text.',
    }))
  }

  refresh() {
    if (this.running) this.write({ cmd: 'refresh' })
  }

  pasteAtField(payload: { fieldId: string; replace: boolean }): Promise<UiaReplaceResult> {
    return this.request<UiaReplaceResult>('paste_at_field', payload, 7000).catch((error: unknown) => ({
      ok: false,
      error: error instanceof Error ? error.message : 'Could not paste the draft.',
    }))
  }

  private rejectPending(message: string) {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(new Error(message))
      this.pending.delete(id)
    }
  }

  dispose() {
    this.stopped = true
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    this.rejectPending('Pencraft is closing.')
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
  }
}
