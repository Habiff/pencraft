// Opt-in action trace for the hover-card chain.
// One JSON line per event in <userData>/trace.log (main + renderer via IPC)
// and <userData>/trace-uia.log (sidecar). Never throws.

import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

let tracePath = ''
let actionCid = ''

export function initTrace(dir: string): string {
  // Opt-in: set PENCRAFT_TRACE=1 before starting the app. Without it no trace
  // file is opened or written (no extra disk writes or data in normal use).
  if (process.env.PENCRAFT_TRACE !== '1') {
    tracePath = ''
    return ''
  }
  tracePath = join(dir, 'trace.log')
  const sidecarLog = join(dir, 'trace-uia.log')
  try {
    if (existsSync(tracePath) && statSync(tracePath).size > 4_000_000) renameSync(tracePath, join(dir, 'trace.old.log'))
    if (existsSync(sidecarLog) && statSync(sidecarLog).size > 4_000_000) renameSync(sidecarLog, join(dir, 'trace-uia.old.log'))
  } catch {
    // ignore
  }
  return sidecarLog
}

export function setActionCid(cid: string): void {
  actionCid = cid
}

export function getActionCid(): string {
  return actionCid
}

export function trace(scope: string, cid: string | null | undefined, event: string, data?: Record<string, unknown>): void {
  if (!tracePath) return
  try {
    const record: Record<string, unknown> = { t: new Date().toISOString(), pid: process.pid, scope, cid: cid || '-', event }
    if (data) {
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) record[key] = value
      }
    }
    appendFileSync(tracePath, `${JSON.stringify(record)}\n`)
  } catch {
    // Tracing must never break the app.
  }
}
