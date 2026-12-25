// SOURCE ONLY checks for installer / upgrade / rollback configuration.
// Nothing here installs or upgrades a real app: installed NSIS upgrade and
// uninstall behavior is NOT TESTED in this Linux sandbox.
// Run with `node --test tests/migration/installer-config.test.mjs`.

import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

function gitShow(path) {
  return execFileSync('git', ['show', `v2.1.3:${path}`], { cwd: root, encoding: 'utf8' })
}

test('version 2.2.0 agrees across root, desktop and lockfile', () => {
  assert.equal(JSON.parse(read('package.json')).version, '2.2.0')
  const desktop = JSON.parse(read('desktop/package.json'))
  assert.equal(desktop.version, '2.2.0')
  assert.equal(desktop.main, 'dist/main.mjs')
  const lock = JSON.parse(read('desktop/package-lock.json'))
  assert.equal(lock.version, '2.2.0')
  assert.equal(lock.packages[''].version, '2.2.0')
  assert.equal(desktop.devDependencies.electron, '45.8.2')
  assert.equal(desktop.devDependencies['electron-builder'], '26.18.0')
})

test('NSIS installer config is per-user, assisted, keeps user data, and has a stable app identity', () => {
  const yml = read('desktop/electron-builder.yml')
  assert.match(yml, /^appId: com\.pencraft\.desktop$/m)
  assert.equal(/^\s*guid:/m.test(yml), false, 'no custom guid override; electron-builder derives a stable one from appId')
  assert.match(yml, /^\s+oneClick: false$/m)
  assert.match(yml, /^\s+perMachine: false$/m)
  assert.match(yml, /^\s+allowToChangeInstallationDirectory: true$/m)
  assert.match(yml, /^\s+createDesktopShortcut: true$/m)
  assert.match(yml, /^\s+createStartMenuShortcut: true$/m)
  assert.match(yml, /^\s+deleteAppDataOnUninstall: false$/m)
  assert.match(yml, /^\s+runAfterFinish: true$/m)
  assert.match(yml, /^\s+artifactName: Pencraft-Setup\.exe$/m)
  assert.match(yml, /^\s+executableName: Pencraft$/m)
  assert.equal(/^\s*include:/m.test(yml), false, 'no custom NSIS include script')
  assert.match(yml, /target: nsis/)
  // The compiled sidecar and legacy helper are packed next to the app.
  assert.match(yml, /from: resources\/pencraft-uia\.exe\s+to: pencraft-uia\.exe/s)
  assert.match(yml, /from: dist\/resources\/win-helper\.ps1\s+to: win-helper\.ps1/s)
  // macOS zip packaging stays separate.
  assert.match(yml, /artifactName: Pencraft-mac-\$\{arch\}\.zip/)
  assert.match(yml, /from: electron\/mac-watch\.js\s+to: mac-watch\.js/s)
})

test('user data lives outside the install folder, so upgrades and reinstalls keep it', () => {
  const main = read('desktop/electron/main.ts')
  assert.match(main, /migrateLegacySecrets\(join\(app\.getPath\('userData'\), 'settings\.json'\), crypto\)/)
  assert.match(main, /new Store\(app\.getPath\('userData'\)/)
  assert.match(main, /bubblePositionsFile = \(\) => join\(app\.getPath\('userData'\), 'bubble-positions\.json'\)/)
  assert.equal(main.includes("app.setPath('userData'"), false, 'userData path is not moved into the install folder')
  const workspace = read('desktop/src/renderer/lib/workspace.ts')
  assert.match(workspace, /export const WORKSPACE_KEY = 'pencraft\.write\.workspace\.v1'/)
  assert.match(workspace, /export const LEGACY_DRAFT_KEY = 'pencraft\.write\.draft\.v1'/)
  // localStorage belongs to the Electron userData profile, not the install dir.
  assert.equal(/installDirectory|resourcesPath/.test(workspace), false)
})

test('v2.1.3 source is compatible with 2.2.0 user data and the 0002 Cloud schema', (t) => {
  let oldStore
  let oldMain
  let oldWriteTab
  let oldStripe
  let oldWorker
  try {
    oldStore = gitShow('desktop/electron/engine/store.ts')
    oldMain = gitShow('desktop/electron/main.ts')
    oldWriteTab = gitShow('desktop/src/renderer/WriteTab.tsx')
    oldStripe = gitShow('cloud/stripe.mjs')
    oldWorker = gitShow('cloud/worker.mjs')
  } catch {
    t.skip('git tag v2.1.3 is not available in this clone')
    return
  }
  // Old defaults have neither 2.2.0 field, so 2.2.0 adds them on upgrade.
  assert.equal(oldStore.includes('pausedUntil:'), false)
  assert.equal(oldStore.includes('adaptive:'), false)
  const candidateStore = read('desktop/electron/engine/store.ts')
  assert.ok(candidateStore.includes('pausedUntil: {}'))
  assert.ok(candidateStore.includes('adaptive: defaultAdaptiveSettings()'))

  // Old builds can still decrypt 2.2.0 enc: secrets on the same machine/keychain.
  assert.match(oldMain, /function makeCrypto\(\): KeyCrypto/)
  assert.ok(oldMain.includes("if (value.startsWith('enc:'))"))
  assert.ok(oldMain.includes("if (value.startsWith('b64:'))"))
  // v2.1.0 wrote b64: when the keychain was unavailable; v2.2.0 migrates those.
  assert.match(oldWriteTab, /pencraft\.write\.draft\.v1/)

  // Old Worker does not touch the new columns, so it runs on a 0001+0002 database.
  assert.equal(oldStripe.includes('stripe_payment_intent'), false)
  assert.equal(oldStripe.includes('reversed_at'), false)
  assert.ok(oldStripe.includes('UPDATE purchases SET paid_at = ?'))
  assert.ok(read('cloud/stripe.mjs').includes('stripe_payment_intent = COALESCE'))
  // Downgrade flows are not built into the updater: only newer versions are offered.
  const updater = read('desktop/electron/updater.ts')
  assert.ok(updater.includes('if (!isNewerVersion(latestVersion, this.deps.currentVersion))'))
})

test('rollback notes are present for the Cloud migration and release pins', () => {
  const cloudReadme = read('cloud/README.md')
  assert.match(cloudReadme, /0001_cloud\.sql.*0002_billing_reversals\.sql/s)
  assert.match(cloudReadme, /purchases created before migration `0002`/)
  assert.match(cloudReadme, /operator reconciliation/)
  const summary = read('docs/evidence/execution-summary.md')
  assert.match(summary, /previous release tag and assets stay immutable/i)
})
