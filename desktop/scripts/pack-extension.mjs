#!/usr/bin/env node
// Packs extension/ for side-loading:
// - release/Pencraft-Extension.zip (Chrome and Edge)
// - release/Pencraft-Extension-Firefox.zip (Firefox, with the event-page manifest)
// Each zip contains one top-level folder, pencraft-extension/, with manifest.json inside.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..', '..')
const src = join(root, 'extension')
const outDir = join(root, 'desktop', 'release')

function collectFiles() {
  const files = {}
  function walk(dir) {
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith('.')) continue
      if (name === 'manifest.firefox.json') continue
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
  return files
}

function writeZip(outFile, files) {
  mkdirSync(outDir, { recursive: true })
  const zipped = zipSync(files, { level: 9 })
  writeFileSync(outFile, zipped)
  return zipped.length
}

const chromiumManifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'))
const firefoxManifest = JSON.parse(readFileSync(join(src, 'manifest.firefox.json'), 'utf8'))

const chromiumFiles = {
  ...collectFiles(),
  'pencraft-extension/LICENSE': new Uint8Array(readFileSync(join(root, 'LICENSE'))),
}
if (!chromiumFiles['pencraft-extension/manifest.json']) {
  console.error('extension/manifest.json was not found; nothing packed.')
  process.exit(1)
}
const chromiumBytes = writeZip(join(outDir, 'Pencraft-Extension.zip'), chromiumFiles)
console.log(
  `Packed ${Object.keys(chromiumFiles).length} files into release/Pencraft-Extension.zip (Chrome/Edge v${chromiumManifest.version}, ${(chromiumBytes / 1024).toFixed(1)} KB)`,
)

const firefoxFiles = {
  ...chromiumFiles,
  'pencraft-extension/manifest.json': new Uint8Array(readFileSync(join(src, 'manifest.firefox.json'))),
}
const firefoxBytes = writeZip(join(outDir, 'Pencraft-Extension-Firefox.zip'), firefoxFiles)
console.log(
  `Packed ${Object.keys(firefoxFiles).length} files into release/Pencraft-Extension-Firefox.zip (Firefox v${firefoxManifest.version}, ${(firefoxBytes / 1024).toFixed(1)} KB)`,
)
