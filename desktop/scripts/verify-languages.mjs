// Checks that every catalog download URL answers 200 and reports sizes.
// Usage: node scripts/verify-languages.mjs

import { build } from 'esbuild'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  entryPoints: [resolve(root, 'electron/engine/catalog.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const code = result.outputFiles[0].text
const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const catalog = mod.LANGUAGE_CATALOG

let failed = 0
let checked = 0
const rows = []
for (const entry of catalog) {
  if (!entry.files) continue
  let total = 0
  let ok = true
  for (const url of [entry.files.aff, entry.files.dic]) {
    checked += 1
    try {
      const head = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20_000) })
      if (!head.ok) {
        ok = false
        rows.push(`FAIL ${entry.id} ${head.status} ${url}`)
      } else {
        total += Number(head.headers.get('content-length')) || 0
      }
    } catch (error) {
      ok = false
      rows.push(`FAIL ${entry.id} ${error instanceof Error ? error.message : error} ${url}`)
    }
  }
  if (!ok) failed += 1
  else rows.push(`ok   ${entry.id.padEnd(6)} ${(total / 1024 / 1024).toFixed(2)} MB`)
}
console.log(rows.join('\n'))
console.log(`\n${checked} files checked, ${failed} packs failed.`)
process.exit(failed === 0 ? 0 : 1)
