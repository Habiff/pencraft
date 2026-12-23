// Runs the PowerShell helper and parses its single-line JSON answer.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

export interface HelperResult {
  ok: boolean
  code?: string
  error?: string
  hwnd?: string
  text?: string
  clipboardBefore?: string | null
}

export class WindowsHelper {
  constructor(private readonly scriptPath: string) {}

  get supported(): boolean {
    return process.platform === 'win32'
  }

  run(command: string, payload?: unknown, timeoutMs = 9000): Promise<HelperResult> {
    if (!this.supported) {
      return Promise.resolve({
        ok: false,
        code: 'unsupported',
        error: 'Checking selected text works in the Windows app. Use the Test area on this computer.',
      })
    }
    if (!existsSync(this.scriptPath)) {
      return Promise.resolve({
        ok: false,
        code: 'missing_helper',
        error: 'The Windows helper script is missing from this build. Reinstall Pencraft.',
      })
    }

    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      this.scriptPath,
    ]
    const env: NodeJS.ProcessEnv = { ...process.env, PENCRAFT_HELPER_CMD: command }
    delete env.ELECTRON_RUN_AS_NODE
    // Payload travels as base64 JSON on stdin. Windows limits a single
    // environment variable to about 32K characters, which long selections or
    // replacements can exceed; stdin has no such limit and stays pure ASCII.
    const input = payload !== undefined ? Buffer.from(JSON.stringify(payload), 'utf8').toString('base64') : ''

    return new Promise((resolve) => {
      let child
      try {
        child = spawn('powershell.exe', args, { windowsHide: true, env, stdio: ['pipe', 'pipe', 'pipe'] })
      } catch (error) {
        resolve({ ok: false, code: 'spawn_failed', error: `Could not start Windows PowerShell: ${error instanceof Error ? error.message : 'unknown error'}` })
        return
      }
      if (child.stdin) {
        child.stdin.on('error', () => {
          // The helper may exit before reading stdin; the close handler reports it.
        })
        child.stdin.end(input)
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
        finish({ ok: false, code: 'timeout', error: 'The Windows helper did not answer in time. Try again.' })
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
        finish({ ok: false, code: 'spawn_failed', error: `Could not start Windows PowerShell: ${error.message}` })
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
          error: detail ? `The Windows helper failed: ${detail}` : 'The Windows helper returned an unexpected answer.',
        })
      })
    })
  }
}
