// Downloads the files that are not stored in git but are bundled in the
// installer: core Hunspell language dictionaries. The optional Light AI model
// and llama.cpp runtime are NOT downloaded here; the app fetches them on
// demand from AI model settings into the user's data folder.

import { createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const WOO = 'https://raw.githubusercontent.com/wooorm/dictionaries/8cfea406b505e4d7df52d5a19bce525df98c54ab/dictionaries'
const CORE_PACKS = ['es', 'fr', 'de', 'pt', 'it', 'nl']

function log(message) {
  process.stdout.write(`${message}\n`)
}

async function download(url, target, { skipIfExists = true, timeoutMs = 300_000 } = {}) {
  if (skipIfExists && existsSync(target) && statSync(target).size > 100) return false
  mkdirSync(dirname(target), { recursive: true })
  log(`Downloading ${url.split('/').pop()} …`)
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}) for ${url}`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target))
  return true
}

async function fetchCorePacks() {
  for (const id of CORE_PACKS) {
    const dir = join(root, 'resources', 'language-packs', id)
    await download(`${WOO}/${id}/index.aff`, join(dir, 'index.aff'))
    await download(`${WOO}/${id}/index.dic`, join(dir, 'index.dic'))
    await download(`${WOO}/${id}/license`, join(dir, 'LICENSE.txt'))
  }
  log(`Core language packs ready: ${CORE_PACKS.join(', ')}`)
}

async function main() {
  await fetchCorePacks()
  log('Assets are ready. Light AI is downloaded by the app on demand.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
