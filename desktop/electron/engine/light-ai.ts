// Manages the optional Light AI: llama.cpp's CPU-only server with the
// Qwen2.5 1.5B Instruct model. The model and runtime are not bundled in the
// installer; they are downloaded on demand into the app's data folder.
// It never touches the GPU and goes to sleep after a period without use.

import { spawn, type ChildProcess } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import type { LightAiStatus, LightState } from '../../shared/types'
import type { LlmEndpoint } from './llm'

export const LIGHT_MODEL_FILE = 'pencraft-light.gguf'
export const LIGHT_MODEL_LABEL = 'Pencraft Light · Qwen2.5 1.5B'
export const LIGHT_MODEL_SIZE_MB = 1066
const NOT_INSTALLED_DETAIL =
  'Download Light AI once (about 1.1 GB) to run a small proofreading model on this PC. Built-in checks work without it.'
const NOT_WINDOWS_DETAIL = 'Light AI downloads work in the Windows app. Connect a model you already use instead.'

function defaultThreads(): number {
  try {
    return Math.max(2, Math.min(4, Math.floor(cpus().length / 2) || 2))
  } catch {
    return 2
  }
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

interface TransientState {
  state: LightState
  detail: string
  progress: number | null
  receivedMB: number | null
  totalMB: number | null
}

export class LightAiManager {
  readonly userDataDir: string
  readonly installDir: string
  private readonly legacyDir: string
  private binary = ''
  private model = ''
  private readonly logPath: string
  private state: LightState = 'stopped'
  private detail = 'Starts when you check text.'
  private child: ChildProcess | null = null
  private port: number | null = null
  private starting: Promise<LlmEndpoint> | null = null
  private idleTimer: NodeJS.Timeout | null = null
  private intentionalStop = false
  private threads: number
  private idleMinutes = 15
  private onChange: (() => void) | null = null
  private transient: TransientState | null = null

  constructor(resourcesDir: string, userDataDir: string) {
    this.userDataDir = userDataDir
    this.installDir = join(userDataDir, 'light-ai')
    this.legacyDir = join(resourcesDir, 'light-ai')
    const logDir = join(userDataDir, 'logs')
    mkdirSync(logDir, { recursive: true })
    this.logPath = join(logDir, 'llama-server.log')
    this.threads = Math.max(1, Math.min(8, defaultThreads()))
    this.resolvePaths()
    if (!this.installed) {
      this.state = 'not-installed'
      this.detail = process.platform === 'win32' ? NOT_INSTALLED_DETAIL : NOT_WINDOWS_DETAIL
    }
  }

  private resolvePaths() {
    const executable = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server'
    const downloadedBinary = join(this.installDir, executable)
    const downloadedModel = join(this.installDir, LIGHT_MODEL_FILE)
    const bundledBinary = join(this.legacyDir, executable)
    const bundledModel = join(this.legacyDir, LIGHT_MODEL_FILE)
    // An existing older bundled copy keeps working; new downloads go to userData.
    this.binary = process.env.PENCRAFT_LIGHT_BIN || (existsSync(downloadedBinary) ? downloadedBinary : bundledBinary)
    this.model = process.env.PENCRAFT_LIGHT_MODEL || (existsSync(downloadedModel) ? downloadedModel : bundledModel)
  }

  /** Re-check installed files after a download or removal. */
  reload() {
    this.resolvePaths()
    if (this.installed) {
      this.transient = null
      if (this.state === 'not-installed' || this.state === 'unavailable' || this.state === 'downloading' || this.state === 'installing') {
        this.state = 'stopped'
        this.detail = 'Ready on CPU. It starts when you check text.'
      }
    } else {
      if (this.child) {
        this.intentionalStop = true
        try {
          this.child.kill()
        } catch {
          // ignore
        }
      }
      this.child = null
      this.port = null
      this.transient = null
      this.state = 'not-installed'
      this.detail = process.platform === 'win32' ? NOT_INSTALLED_DETAIL : NOT_WINDOWS_DETAIL
    }
    this.emit()
  }

  setListener(listener: () => void) {
    this.onChange = listener
  }

  private emit() {
    this.onChange?.()
  }

  get available(): boolean {
    return this.installed
  }

  get installed(): boolean {
    try {
      return (
        existsSync(this.binary) &&
        existsSync(this.model) &&
        statSync(this.binary).size > 1000 &&
        statSync(this.model).size > 1_000_000
      )
    } catch {
      return false
    }
  }

  get binaryPath(): string {
    return this.binary
  }

  get modelPath(): string {
    return this.model
  }

  get runtimeDir(): string {
    return dirname(this.binary)
  }

  setTransient(state: LightState, detail: string, progress: number | null = null, receivedMB: number | null = null, totalMB: number | null = null) {
    this.transient = { state, detail, progress, receivedMB, totalMB }
    this.emit()
  }

  clearTransient() {
    this.transient = null
    this.emit()
  }

  getStatus(): LightAiStatus {
    const installed = this.installed
    let state: LightState
    let detail: string
    if (this.transient) {
      state = this.transient.state
      detail = this.transient.detail
    } else if (!installed) {
      state = 'not-installed'
      detail = process.platform === 'win32' ? NOT_INSTALLED_DETAIL : NOT_WINDOWS_DETAIL
    } else {
      state = this.state
      detail = this.detail
    }
    return {
      available: installed,
      installed,
      canDownload: process.platform === 'win32' && !installed,
      state,
      detail,
      modelLabel: LIGHT_MODEL_LABEL,
      modelSizeMB: LIGHT_MODEL_SIZE_MB,
      threads: this.threads,
      idleMinutes: this.idleMinutes,
      downloadProgress: this.transient?.progress ?? null,
      downloadReceivedMB: this.transient?.receivedMB ?? null,
      downloadTotalMB: this.transient?.totalMB ?? null,
    }
  }

  get endpoint(): LlmEndpoint | null {
    if (this.state !== 'ready' || !this.port) return null
    return { baseUrl: `http://127.0.0.1:${this.port}/v1`, model: 'pencraft-light', label: LIGHT_MODEL_LABEL }
  }

  configure(threads: number, idleMinutes: number) {
    const nextThreads = Math.max(1, Math.min(8, Math.round(threads) || 4))
    const nextIdle = Math.max(0, Math.min(240, Math.round(idleMinutes) || 0))
    const threadsChanged = nextThreads !== this.threads
    this.threads = nextThreads
    this.idleMinutes = nextIdle
    if (threadsChanged && this.state === 'ready') {
      // Restart on the next request with the new CPU thread count.
      this.stop('Using the new CPU setting on the next check.')
    } else if (this.state === 'ready') {
      this.touchIdleTimer()
    }
    this.emit()
  }

  private touchIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    if (this.idleMinutes <= 0 || this.state !== 'ready') return
    this.idleTimer = setTimeout(() => {
      this.stop('Sleeping after a quiet period. It starts again on the next check.')
    }, this.idleMinutes * 60_000)
    this.idleTimer.unref?.()
  }

  private logTail(): string {
    try {
      const text = readFileSync(this.logPath, 'utf8')
      const lines = text.trim().split(/\r?\n/).filter(Boolean)
      return lines.slice(-3).join(' ').slice(0, 300)
    } catch {
      return ''
    }
  }

  private async waitForHealth(port: number, child: ChildProcess): Promise<void> {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error('The light AI stopped while starting.')
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1200) })
        if (response.ok) {
          const body = (await response.json().catch(() => null)) as { status?: string } | null
          if (!body || body.status === 'ok') return
        }
      } catch {
        // Keep waiting while the model loads.
      }
      await sleep(250)
    }
    throw new Error('The light AI took too long to start.')
  }

  async ensureStarted(threads?: number, idleMinutes?: number): Promise<LlmEndpoint> {
    if (threads !== undefined || idleMinutes !== undefined) {
      this.configure(threads ?? this.threads, idleMinutes ?? this.idleMinutes)
    }
    if (!this.installed) {
      throw new Error('Light AI is not downloaded yet. Download it in AI settings, or connect a model you already use.')
    }
    if (this.state === 'ready' && this.port && this.child && this.child.exitCode === null) {
      this.touchIdleTimer()
      return { baseUrl: `http://127.0.0.1:${this.port}/v1`, model: 'pencraft-light', label: LIGHT_MODEL_LABEL }
    }
    if (this.starting) return this.starting

    this.starting = this.startServer()
    try {
      return await this.starting
    } finally {
      this.starting = null
    }
  }

  private async startServer(): Promise<LlmEndpoint> {
    this.intentionalStop = false
    this.state = 'starting'
    this.detail = 'Starting on CPU…'
    this.emit()
    let port: number
    try {
      port = await freePort()
    } catch {
      this.state = 'error'
      this.detail = 'Could not find a free local port.'
      this.emit()
      throw new Error(this.detail)
    }
    let logFd: number | null = null
    try {
      logFd = openSync(this.logPath, 'w')
      const args = [
        '-m', this.model,
        '--host', '127.0.0.1',
        '--port', String(port),
        '-c', '4096',
        '-np', '1',
        '-t', String(this.threads),
        '-ngl', '0',
        '--no-webui',
        '--no-slots',
      ]
      const child = spawn(this.binary, args, {
        cwd: this.runtimeDir,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
      })
      this.child = child
      child.once('error', (error) => {
        if (this.child !== child) return
        this.state = 'error'
        this.detail = `Light AI could not start: ${error.message}`
        this.child = null
        this.port = null
        this.emit()
      })
      child.once('exit', (code) => {
        if (this.child !== child) return
        this.child = null
        this.port = null
        if (this.state === 'ready' || this.state === 'starting') {
          this.state = this.intentionalStop ? 'stopped' : 'error'
          this.detail = this.intentionalStop ? 'Sleeping. It starts again on the next check.' : `Light AI stopped unexpectedly (code ${code ?? '?'}). ${this.logTail()}`
          this.emit()
        }
      })
      await this.waitForHealth(port, child)
      if (child.exitCode !== null) throw new Error(`The light AI exited while starting. ${this.logTail()}`)
      this.port = port
      this.state = 'ready'
      this.detail = `Ready on CPU only · ${this.threads} thread${this.threads === 1 ? '' : 's'} · no GPU`
      this.touchIdleTimer()
      this.emit()
      return { baseUrl: `http://127.0.0.1:${port}/v1`, model: 'pencraft-light', label: LIGHT_MODEL_LABEL }
    } catch (error) {
      if (this.child) {
        this.intentionalStop = true
        try {
          this.child.kill()
        } catch {
          // ignore
        }
      }
      this.child = null
      this.port = null
      this.state = 'error'
      this.detail = `Light AI could not start. ${error instanceof Error ? error.message : ''}`.trim()
      this.emit()
      throw new Error(this.detail)
    } finally {
      if (logFd !== null) {
        try {
          // The child holds its own duplicated descriptor; the parent copy can close.
          closeSync(logFd)
        } catch {
          // ignore
        }
      }
    }
  }

  stop(detail = 'Stopped.') {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    this.intentionalStop = true
    const child = this.child
    this.child = null
    this.port = null
    if (child) {
      try {
        child.kill()
      } catch {
        // ignore
      }
    }
    if (this.installed) {
      this.state = 'stopped'
      this.detail = detail
    }
    this.emit()
  }

  shutdown() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    this.intentionalStop = true
    if (this.child) {
      try {
        this.child.kill()
      } catch {
        // ignore
      }
    }
    this.child = null
  }
}
