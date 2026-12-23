#!/usr/bin/env node
// Packs extension/ into release/Pencraft-Extension.zip for side-loading.
// The zip contains one top-level folder, pencraft-extension/, with manifest.json inside.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..', '..')
const src = join(root, 'extension')
const outDir = join(root, 'desktop', 'release')
const outFile = join(outDir, 'Pencraft-Extension.zip')

const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'))
const files = {}
function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      walk(full)
    } else if (!/\.zip$/i.test(name)) {
      const rel = relative(src, full).split('\\').join('/')
      files[`pencraft-extension/${rel}`] = new Uint8Array(readFileSync(full))
    }
  }
}
walk(src)
if (!files['pencraft-extension/manifest.json']) {
  console.error('extension/manifest.json was not found; nothing packed.')
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })
const zipped = zipSync(files, { level: 9 })
writeFileSync(outFile, zipped)
console.log(`Packed ${Object.keys(files).length} files into release/Pencraft-Extension.zip (v${manifest.version}, ${(zipped.length / 1024).toFixed(1)} KB)`)
