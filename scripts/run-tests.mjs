// Runs the candidate test suites that need no accounts, network or installed app.
// Run from the repository root: node scripts/run-tests.mjs
// Requires Node.js 24+ (Cloud tests use node:sqlite) and installed dependencies in
// desktop/node_modules (esbuild, harper.js, hunspell-asm, diff).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const desktop = join(root, 'desktop')
const esbuild = join(desktop, 'node_modules', 'esbuild', 'bin', 'esbuild')
const tmp = mkdtempSync(join(tmpdir(), 'pencraft-tests-'))
// Bundles stay inside desktop/ so external packages (diff, harper.js, hunspell-asm) resolve.
const bundleDir = join(desktop, 'scripts', `.test-bundles-${process.pid}`)
mkdirSync(bundleDir, { recursive: true })

if (!existsSync(esbuild)) {
  console.error('Missing desktop/node_modules. Run "npm ci" in desktop/ first.')
  process.exit(1)
}

const suites = []
function record(name, code, output = '') {
  const tail = output.trim().split('\n').slice(-1)[0] ?? ''
  suites.push({ name, ok: code === 0, code, tail })
  console.log(`\n=== ${name}: ${code === 0 ? 'PASS' : `FAIL (exit ${code})`} ===`)
}

function runNode(name, args, cwd = root) {
  const res = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } })
  process.stdout.write(res.stdout ?? '')
  process.stderr.write(res.stderr ?? '')
  record(name, res.status ?? 1, (res.stdout ?? '') + (res.stderr ?? ''))
}

function bundleAndRun(name, entry, { args = [], alias = [] } = {}) {
  const out = join(bundleDir, `${name.replace(/[^a-z0-9-]+/gi, '-')}.mjs`)
  const build = spawnSync(
    esbuild,
    [
      entry,
      '--bundle',
      '--platform=node',
      '--format=esm',
      `--outfile=${out}`,
      '--external:harper.js',
      '--external:harper.js/*',
      '--external:hunspell-asm',
      '--external:diff',
      ...alias.map((value) => `--alias:${value}`),
    ],
    { cwd: desktop, encoding: 'utf8' },
  )
  if (build.status !== 0) {
    process.stderr.write(build.stderr ?? '')
    console.log(`\n=== ${name}: FAIL (bundle failed) ===`)
    suites.push({ name, ok: false, code: build.status ?? 1, tail: 'bundle failed' })
    return
  }
  runNode(name, [out, ...args], desktop)
}

try {
  runNode('check-versions', ['scripts/check-versions.mjs'])

  const sharedTests = readdirSync(join(desktop, 'shared'))
    .filter((file) => file.endsWith('.test.mjs'))
    .sort()
    .map((file) => join('desktop', 'shared', file))
  runNode('desktop/shared tests', ['--test', ...sharedTests])

  runNode('cloud/stripe + cloud/worker tests', ['--test', 'cloud/stripe.test.mjs', 'cloud/worker.test.mjs'])
  runNode('tests/security/cloud-logging', ['--test', 'tests/security/cloud-logging.test.mjs'])

  bundleAndRun('desktop/scripts/v2-check', 'scripts/v2-check.ts')
  bundleAndRun('desktop/scripts/check-adaptive-safety', 'scripts/check-adaptive-safety.ts')
  bundleAndRun('desktop/scripts/check-workspace', 'scripts/check-workspace.ts')
  bundleAndRun('desktop/scripts/check-credentials', 'scripts/check-credentials.ts')
  bundleAndRun('desktop/scripts/check-native-safety', 'scripts/check-native-safety.ts')
  bundleAndRun('desktop/scripts/check-pause', 'scripts/check-pause.ts')
  bundleAndRun('desktop/scripts/check-engine-fixes', 'scripts/check-engine-fixes.ts')
  bundleAndRun('tests/security/cloud-desktop', '../tests/security/cloud-desktop.test.ts', {
    alias: ['electron=../tests/security/electron-stub.mjs'],
  })
  bundleAndRun('tests/security/egress', '../tests/security/egress.test.ts')
  bundleAndRun('corpus evaluation (report only)', 'scripts/eval-corpus.ts', {
    args: ['--no-docs', '--out', join(tmp, 'corpus-results')],
  })
  bundleAndRun('tests/native/live-native', '../tests/native/check-live-native.ts')
  runNode('tests/migration', ['tests/migration/run.mjs'])
  runNode('tests/cloud-testmode', ['tests/cloud-testmode/run.mjs'])
  const heldout = spawnSync('sh', ['tests/heldout/run.sh'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_NO_WARNINGS: '1' },
  })
  process.stdout.write(heldout.stdout ?? '')
  process.stderr.write(heldout.stderr ?? '')
  record('tests/heldout', heldout.status ?? 1, (heldout.stdout ?? '') + (heldout.stderr ?? ''))
} finally {
  rmSync(tmp, { recursive: true, force: true })
  rmSync(bundleDir, { recursive: true, force: true })
}

console.log('\n================ Test summary ================')
for (const suite of suites) {
  console.log(`${suite.ok ? 'PASS' : 'FAIL'}  ${suite.name}${suite.tail ? `  — ${suite.tail}` : ''}`)
}
const failed = suites.filter((suite) => !suite.ok)
console.log(`\n${suites.length - failed.length} of ${suites.length} suites passed.`)
console.log(`Browser extension checks are separate: PENCRAFT_PLAYWRIGHT=<dir with playwright> node tests/browser/run.mjs`)
process.exit(failed.length === 0 ? 0 : 1)
