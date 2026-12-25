// Verifies that candidate versions and public download pins agree.
// Run from the repository root: node scripts/check-versions.mjs
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CANDIDATE = '2.2.0'
const PUBLIC = '2.1.3'
const MAC = '2.1.0'

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
}
function read(rel) {
  const path = join(root, rel)
  if (!existsSync(path)) return null
  return readFileSync(path, 'utf8')
}
function json(rel) {
  const text = read(rel)
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Candidate source version: 2.2.0 everywhere.
const rootPkg = json('package.json')
const desktopPkg = json('desktop/package.json')
const lock = json('desktop/package-lock.json')
const ext = json('extension/manifest.json')
const extFx = json('extension/manifest.firefox.json')
const llm = read('desktop/electron/engine/llm.ts') ?? ''
const csproj = read('desktop/sidecar/PencraftUia/PencraftUia.csproj') ?? ''
const v2check = read('desktop/scripts/v2-check.ts') ?? ''

check('package.json version', rootPkg?.version === CANDIDATE, rootPkg?.version)
check('desktop/package.json version', desktopPkg?.version === CANDIDATE, desktopPkg?.version)
check('desktop/package-lock.json version', lock?.version === CANDIDATE, lock?.version)
check('desktop/package-lock.json root package version', lock?.packages?.['']?.version === CANDIDATE, lock?.packages?.['']?.version)
check('extension/manifest.json version', ext?.version === CANDIDATE, ext?.version)
check('extension/manifest.firefox.json version', extFx?.version === CANDIDATE, extFx?.version)
check('llm.ts Codex version header', llm.includes(`version: '${CANDIDATE}'`), (llm.match(/version: '[^']+'/) ?? [''])[0])
check('v2-check.ts expects candidate header', v2check.includes(`req.headers.version, '${CANDIDATE}'`) && !v2check.includes("req.headers.version, '2.1.1'"))
check('PencraftUia.csproj version', csproj.includes(`<Version>${CANDIDATE}</Version>`))

// Public site pins: latest real releases only.
const content = read('src/content.ts') ?? ''
check('site version pin', content.includes(`version: '${PUBLIC}'`))
check('site macOS version pin', content.includes(`macVersion: '${MAC}'`))
check('Windows installer URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Setup.exe'`))
check('Windows checksum URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Setup.exe.sha256'`))
check('macOS arm64 URL pin', content.includes(`/releases/download/v${MAC}/Pencraft-mac-arm64.zip'`))
check('macOS arm64 checksum URL pin', content.includes(`/releases/download/v${MAC}/Pencraft-mac-arm64.zip.sha256'`))
check('macOS Intel URL pin', content.includes(`/releases/download/v${MAC}/Pencraft-mac-x64.zip'`))
check('macOS Intel checksum URL pin', content.includes(`/releases/download/v${MAC}/Pencraft-mac-x64.zip.sha256'`))
check('Chromium extension URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension.zip'`))
check('Chromium extension checksum URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension.zip.sha256'`))
check('Firefox extension URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension-Firefox.zip'`))
check('Firefox extension checksum URL pin', content.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension-Firefox.zip.sha256'`))
check('site never uses /releases/latest', !content.includes('/releases/latest'))

const indexHtml = read('index.html') ?? ''
check('index.html softwareVersion', indexHtml.includes(`"softwareVersion": "${PUBLIC}"`))
check('index.html downloadUrl', indexHtml.includes(`/releases/tag/v${PUBLIC}"`))
check('index.html og image cache key', indexHtml.includes(`og-image.png?v=${PUBLIC}`))

const privacy = read('public/privacy/index.html') ?? ''
check('privacy page drops aggregate analytics claim', !privacy.includes('aggregate analytics'))
check('privacy page describes Cloud, GitHub, Stripe and session token', privacy.includes('GitHub sign-in') && privacy.includes('Stripe') && privacy.includes('session token'))

const readme = read('README.md') ?? ''
check('README has no /releases/latest links', !readme.includes('/releases/latest/download'))
check('README pins Windows installer', readme.includes(`/releases/download/v${PUBLIC}/Pencraft-Setup.exe`))
check('README pins macOS zips to latest macOS release', readme.includes(`/releases/download/v${MAC}/Pencraft-mac-arm64.zip`) && readme.includes(`/releases/download/v${MAC}/Pencraft-mac-x64.zip`))
check('README pins extension zips', readme.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension.zip`) && readme.includes(`/releases/download/v${PUBLIC}/Pencraft-Extension-Firefox.zip`))
check('README no stale 2.1.1 candidate text', !readme.includes('2.1.1 candidate') && !readme.includes('targets 2.1.1') && !readme.includes('writing harness passes 32'))
check('README no "Planned" Cloud row', !/Pencraft Cloud \| Optional hosted AI credits \| Planned/.test(readme))

let failed = 0
for (const item of results) {
  if (!item.ok) failed += 1
  console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.ok || !item.detail ? '' : `  [${item.detail}]`}`)
}
console.log(`\ncheck-versions: ${results.length - failed} pass, ${failed} fail`)
process.exit(failed === 0 ? 0 : 1)
