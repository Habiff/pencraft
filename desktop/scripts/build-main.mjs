// Bundle the Electron main process and preload scripts.
import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'dist')

await mkdir(out, { recursive: true })

await build({
  entryPoints: [resolve(root, 'electron/main.ts')],
  outfile: resolve(out, 'main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  external: ['electron', 'harper.js', 'harper.js/*', 'hunspell-asm', 'diff'],
  logLevel: 'info',
})

await build({
  entryPoints: [resolve(root, 'electron/preload.ts')],
  outfile: resolve(out, 'preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: false,
  external: ['electron'],
  logLevel: 'info',
})

await mkdir(resolve(out, 'resources'), { recursive: true })
await copyFile(resolve(root, 'electron/win-helper.ps1'), resolve(out, 'resources/win-helper.ps1'))
console.log('Main, preload and helper script built.')
