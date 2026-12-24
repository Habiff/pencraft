// Bundle the Electron main process and preload scripts.
import { build } from 'esbuild'
import { access, copyFile, mkdir } from 'node:fs/promises'
import { createPublicKey } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'dist')

await mkdir(out, { recursive: true })

const teamsEntry = resolve(root, '../ee/teams.ts')
const teamsKey = process.env.PENCRAFT_TEAMS_PUBLIC_KEY
if (teamsKey) {
  if (!teamsKey.startsWith('-----BEGIN PUBLIC KEY-----') || createPublicKey(teamsKey).asymmetricKeyType !== 'ed25519') {
    throw new Error('PENCRAFT_TEAMS_PUBLIC_KEY must contain an Ed25519 public key in PEM format.')
  }
  await access(teamsEntry)
}

await build({
  entryPoints: [resolve(root, 'electron/main.ts')],
  outfile: resolve(out, 'main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  external: ['electron', 'harper.js', 'harper.js/*', 'hunspell-asm', 'diff'],
  define: teamsKey ? { PENCRAFT_TEAMS_KEY: JSON.stringify(teamsKey) } : {},
  plugins: teamsKey ? [{
    name: 'teams-edition',
    setup(builder) {
      builder.onResolve({ filter: /^\.\/teams$/ }, (args) => {
        if (resolve(args.importer) === resolve(root, 'electron/main.ts')) return { path: teamsEntry }
      })
    },
  }] : [],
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
