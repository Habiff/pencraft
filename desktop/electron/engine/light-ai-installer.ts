// Downloads and installs the optional Light AI on demand: the pinned llama.cpp
// Windows CPU runtime and the Qwen2.5 1.5B Instruct GGUF model. Files land in
// the app's data folder, never in the installer. All sources and hashes are
// pinned; the model is checked with SHA-256 before it is used.

import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { unzipSync } from 'fflate'

import type { LightState } from '../../shared/types'
import { LIGHT_MODEL_FILE, LIGHT_MODEL_LABEL, LightAiManager } from './light-ai'

const LLAMA_TAG = 'b13662'
const RUNTIME_URL = `https://github.com/ggml-org/llama.cpp/releases/download/${LLAMA_TAG}/llama-${LLAMA_TAG}-bin-win-cpu-x64.zip`
const RUNTIME_SHA256 = '04cafc9d3b4950b7f1e35643e9db30cdc6d2abea959a29a7a0c5348f91fc17b1'
const RUNTIME_BYTES = 27_763_282
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
const MODEL_SHA256 = '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
const MODEL_BYTES = 1_117_320_736
const MODEL_LICENSE_URL = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/LICENSE'
const LLAMA_LICENSE_URL = 'https://raw.githubusercontent.com/ggml-org/llama.cpp/master/LICENSE'
const TOTAL_BYTES = RUNTIME_BYTES + MODEL_BYTES

function mb(bytes: number): number {
  return Math.round((bytes / 1024 / 1024) * 10) / 10
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256')
  const data = readFileSync(path)
  hash.update(data)
  return hash.digest('hex')
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'follow' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

export type DownloadOutcome = { ok: true } | { ok: false; cancelled?: boolean; error: string }

export class LightAiInstaller {
  private controller: AbortController | null = null
  private active: Promise<DownloadOutcome> | null = null

  constructor(private readonly light: LightAiManager) {}

  get busy(): boolean {
    return this.active !== null
  }

  private report(state: LightState, detail: string, progress: number | null, receivedBytes: number | null, totalBytes: number | null) {
    this.light.setTransient(
      state,
      detail,
      progress === null ? null : Math.max(0, Math.min(100, Math.round(progress))),
      receivedBytes === null ? null : mb(receivedBytes),
      totalBytes === null ? null : mb(totalBytes),
    )
  }

  download(): Promise<DownloadOutcome> {
    if (this.active) return this.active
    if (this.light.installed) return Promise.resolve({ ok: true })
    if (process.platform !== 'win32') {
      return Promise.resolve({ ok: false, error: 'Light AI downloads are available in the Windows app.' })
    }
    this.active = this.run().finally(() => {
      this.active = null
      this.controller = null
    })
    return this.active
  }

  cancel() {
    try {
      this.controller?.abort()
    } catch {
      // ignore
    }
  }

  async remove(): Promise<void> {
    this.cancel()
    try {
      if (this.active) await this.active.catch(() => undefined)
    } catch {
      // ignore
    }
    this.light.stop('Light AI was removed.')
    try {
      rmSync(this.light.installDir, { recursive: true, force: true })
      // Also remove an older bundled copy if the user's install has one in a writable location.
    } catch {
      // ignore; reload still reports what is actually present
    }
    this.light.reload()
  }

  private async run(): Promise<DownloadOutcome> {
    const dir = this.light.installDir
    const controller = new AbortController()
    this.controller = controller
    const binaryPath = join(dir, 'llama-server.exe')
    const modelPath = join(dir, LIGHT_MODEL_FILE)
    const modelPart = `${modelPath}.part`
    try {
      mkdirSync(dir, { recursive: true })
      let doneBytes = 0

      // 1. Runtime + the model.
      if (!existsSync(binaryPath) || statSync(binaryPath).size < 1000) {
        this.report('downloading', 'Downloading the Light AI runtime (about 27 MB)…', (doneBytes / TOTAL_BYTES) * 100, doneBytes, TOTAL_BYTES)
        const response = await fetch(RUNTIME_URL, { redirect: 'follow', signal: controller.signal })
        if (!response.ok || !response.body) throw new Error(`Runtime download failed (HTTP ${response.status}).`)
        const chunks: Buffer[] = []
        await pipeline(
          Readable.fromWeb(response.body as never),
          new Transform({
            transform(chunk: Buffer, _enc, cb) {
              chunks.push(Buffer.from(chunk))
              cb()
            },
          }),
        )
        const zipBuffer = Buffer.concat(chunks)
        if (createHash('sha256').update(zipBuffer).digest('hex') !== RUNTIME_SHA256) {
          throw new Error('The runtime download did not match its checksum. Try again.')
        }
        const entries = unzipSync(new Uint8Array(zipBuffer))
        let count = 0
        for (const [name, data] of Object.entries(entries)) {
          const base = name.split('/').pop() ?? name
          if (!(base === 'llama-server.exe' || base.toLowerCase().endsWith('.dll') || base.startsWith('LICENSE'))) continue
          writeFileSync(join(dir, base), data)
          count += 1
        }
        if (!existsSync(binaryPath) || count === 0) throw new Error('The runtime download did not contain llama-server.exe.')
        doneBytes = RUNTIME_BYTES
      } else {
        doneBytes = RUNTIME_BYTES
      }

      // 2. Model weights, streamed to a .part file and checked before use.
      if (!existsSync(modelPath) || statSync(modelPath).size !== MODEL_BYTES) {
        if (existsSync(modelPart)) {
          try { rmSync(modelPart, { force: true }) } catch { /* ignore */ }
        }
        this.report('downloading', 'Downloading Light AI · 0 MB of 1.1 GB', (doneBytes / TOTAL_BYTES) * 100, doneBytes, TOTAL_BYTES)
        const response = await fetch(MODEL_URL, { redirect: 'follow', signal: controller.signal })
        if (!response.ok || !response.body) throw new Error(`Model download failed (HTTP ${response.status}).`)
        const hash = createHash('sha256')
        let received = 0
        let lastReport = 0
        let fd: number | null = null
        try {
          fd = openSync(modelPart, 'w')
          const reader = (response.body as ReadableStream<Uint8Array>).getReader()
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            if (controller.signal.aborted) {
              try { await reader.cancel() } catch { /* ignore */ }
              throw Object.assign(new Error('cancelled'), { name: 'AbortError' })
            }
            if (!value || value.byteLength === 0) continue
            const buf = Buffer.from(value)
            hash.update(buf)
            writeAll(fd, buf)
            received += buf.byteLength
            const now = Date.now()
            if (now - lastReport > 220) {
              lastReport = now
              const totalDone = doneBytes + received
              this.report(
                'downloading',
                `Downloading Light AI · ${mb(totalDone)} MB of ${mb(TOTAL_BYTES)} MB`,
                (totalDone / TOTAL_BYTES) * 100,
                totalDone,
                TOTAL_BYTES,
              )
            }
          }
        } finally {
          if (fd !== null) {
            try { closeSync(fd) } catch { /* ignore */ }
          }
        }
        if (!existsSync(modelPart)) throw new Error('The model download stopped before it finished.')
        const size = statSync(modelPart).size
        if (size !== MODEL_BYTES) {
          throw new Error(`The model download is incomplete (${mb(size)} MB of ${mb(MODEL_BYTES)} MB). Try again.`)
        }
        if (hash.digest('hex') !== MODEL_SHA256) {
          throw new Error('The model download did not match its checksum. Try again.')
        }
        renameSync(modelPart, modelPath)
        doneBytes = TOTAL_BYTES
      }

      this.report('installing', 'Finishing Light AI…', 100, TOTAL_BYTES, TOTAL_BYTES)
      // License texts travel with the downloaded model.
      for (const [url, name] of [
        [MODEL_LICENSE_URL, 'LICENSE-Qwen2.5.txt'],
        [LLAMA_LICENSE_URL, 'LICENSE-llama.cpp.txt'],
      ] as const) {
        const target = join(dir, name)
        if (existsSync(target)) continue
        try {
          writeFileSync(target, await fetchText(url))
        } catch {
          // License files are best effort; the app's third-party notices list them too.
        }
      }

      this.light.reload()
      return { ok: true }
    } catch (error) {
      try {
        if (existsSync(modelPart)) rmSync(modelPart, { force: true })
      } catch {
        // ignore
      }
      this.light.reload()
      const cancelled = error instanceof Error && (error.name === 'AbortError' || controller.signal.aborted)
      if (cancelled) return { ok: false, cancelled: true, error: 'Download cancelled.' }
      return { ok: false, error: error instanceof Error ? error.message : 'The Light AI download failed.' }
    }
  }
}

function writeAll(fd: number, buf: Buffer) {
  let offset = 0
  while (offset < buf.length) {
    offset += writeSync(fd, buf, offset, buf.length - offset)
  }
}

// Keep the label exported for UI copy that imports it from here.
export { LIGHT_MODEL_LABEL }
