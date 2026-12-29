// Runs the migration / upgrade / rollback checks (offline, Linux sandbox only).
// Usage from the repository root: node tests/migration/run.mjs
// Requires Node.js 24+ (node:sqlite) and desktop/node_modules (esbuild).
// Bundles the TypeScript tests into a temp folder; creates no repo artifacts.

import { spawnSync, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const desktop = join(root, 'desktop')
const esbuild = join(desktop, 'node_modules', 'esbuild', 'bin', 'esbuild')

if (!existsSync(esbuild)) {
  console.error('Missing desktop/node_modules/esbuild. Run "npm ci" in desktop/ first.')
  process.exit(1)
}

const tmp = mkdtempSync(join(tmpdir(), 'pencraft-migration-tests-'))
const tsTests = ['workspace-upgrade.test.ts', 'settings-upgrade.test.ts', 'updater-upgrade.test.ts', 'rollback-v213.test.ts']
const mjsTests = ['cloud-migrations.test.mjs', 'installer-config.test.mjs']
const runs = []

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return 'unavailable'
  }
}

function run(name, args) {
  console.log(`\n=== ${name} ===`)
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_NO_WARNINGS: '1', PENCRAFT_REPO_ROOT: root },
  })
  process.stdout.write(result.stdout ?? '')
  process.stderr.write(result.stderr ?? '')
  const text = (result.stdout ?? '') + (result.stderr ?? '')
  const pass = Number(/^# pass (\d+)/m.exec(text)?.[1] ?? 0)
  const fail = Number(/^# fail (\d+)/m.exec(text)?.[1] ?? 0)
  const skip = Number(/^# skipped (\d+)/m.exec(text)?.[1] ?? 0)
  runs.push({ name, code: result.status ?? 1, pass, fail, skip })
}

console.log(`commit ${git(['rev-parse', 'HEAD'])}`)
console.log(`node ${process.version}`)
console.log(`esbuild ${spawnSync(esbuild, ['--version'], { encoding: 'utf8' }).stdout?.trim()}`)

try {
  for (const file of tsTests) {
    const out = join(tmp, file.replace(/\.ts$/, '.mjs'))
    const build = spawnSync(
      esbuild,
      [join(here, file), '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`],
      { cwd: desktop, encoding: 'utf8' },
    )
    if (build.status !== 0) {
      console.error(`bundle failed for ${file}\n${build.stderr ?? ''}`)
      runs.push({ name: file, code: build.status ?? 1, pass: 0, fail: 1, skip: 0 })
      continue
    }
    run(file, ['--test', '--test-reporter=tap', out])
  }
  for (const file of mjsTests) run(file, ['--test', '--test-reporter=tap', join(here, file)])
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log('\n================ Migration test summary ================')
for (const item of runs) {
  console.log(`${item.code === 0 ? 'PASS' : 'FAIL'}  ${item.name}  pass=${item.pass} fail=${item.fail} skipped=${item.skip}`)
}
const failed = runs.filter((item) => item.code !== 0)
console.log(`\n${runs.length - failed.length} of ${runs.length} files passed; ${runs.reduce((n, r) => n + r.pass, 0)} checks passed, ${runs.reduce((n, r) => n + r.fail, 0)} failed, ${runs.reduce((n, r) => n + r.skip, 0)} skipped.`)
process.exit(failed.length === 0 ? 0 : 1)
