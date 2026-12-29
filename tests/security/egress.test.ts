// Offline-engine egress check and AI input-cap canary checks.
// Build and run from desktop/ so harper.js resolves and resources/ is found:
//   npx esbuild ../tests/security/egress.test.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.check-egress.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.check-egress.mjs

import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BuiltinChecker } from '../../desktop/electron/engine/checker'
import { LanguageManager } from '../../desktop/electron/engine/language-manager'
import {
  chatWithAi,
  runWritingTask,
  LIGHT_CHAT_CHARS,
  LIGHT_WRITING_CHARS,
  MAX_CHAT_CONTEXT_CHARS,
  MAX_WRITING_CHARS,
} from '../../desktop/electron/engine/writing'
import type { LlmEndpoint } from '../../desktop/electron/engine/llm'

const CANARY = 'PC-CANARY-EGRESS-TAIL'

let passed = 0
let failed = 0
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function main() {
  const realFetch = globalThis.fetch
  const networkAttempts: string[] = []
  const embeddedWasmLoads: number[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    // harper.js loads its embedded WebAssembly from an in-memory data: URL.
    // That does not touch the network; allow only that scheme.
    if (url.startsWith('data:')) {
      embeddedWasmLoads.push(url.length)
      return realFetch(input as RequestInfo, init)
    }
    networkAttempts.push(url.slice(0, 120))
    throw new Error('Unexpected network call: ' + url.slice(0, 120))
  }) as typeof fetch

  const userData = mkdtempSync(join(tmpdir(), 'pencraft-egress-'))
  try {
    const resources = join(process.cwd(), 'resources')
    const languages = new LanguageManager(resources, userData)
    const checker = new BuiltinChecker(languages)

    await check('offline English check gives real fixes with zero network calls (embedded WASM data URL only)', async () => {
      const result = await checker.check('Teh quick brown fox jump over the lazy dog.', {
        enabledLanguages: ['en'], autoDetectLanguage: true, defaultLanguage: 'auto',
      })
      assert.equal(result.language.code, 'en')
      const originals = result.issues.map((issue) => issue.original.toLowerCase())
      assert.ok(result.issues.length >= 2, 'expected at least two suggestions')
      assert.ok(originals.includes('teh'), 'expected a suggestion for Teh')
      assert.ok(originals.includes('jump'), 'expected a suggestion for jump')
      const teh = result.issues.find((issue) => issue.original.toLowerCase() === 'teh')
      assert.match(teh!.replacement.toLowerCase(), /^the$/)
      for (const issue of result.issues) {
        assert.ok(issue.original && issue.note, 'each issue has text and an explanation')
      }
      console.log('     real output: ' + result.issues.map((issue) => `${issue.original}->${issue.replacement}`).join(', '))
      console.log('     embedded WASM data URLs loaded: ' + embeddedWasmLoads.length)
      assert.equal(networkAttempts.length, 0)
    })

    await check('offline spelling with a bundled language pack makes no network call', async () => {
      if (!languages.isInstalled('es')) {
        console.log('     skipped: Spanish pack is not present in desktop/resources/language-packs')
        return
      }
      const result = await checker.check('Hola, esto es una pruebba.', {
        enabledLanguages: ['en', 'es'], autoDetectLanguage: true, defaultLanguage: 'auto',
      })
      assert.equal(result.language.code, 'es')
      assert.ok(result.issues.some((issue) => issue.original.toLowerCase() === 'pruebba'), 'expected a spelling suggestion')
      assert.equal(networkAttempts.length, 0)
    })

    await check('unsupported-language text falls back with a note and no network', async () => {
      const result = await checker.check('你好，这是一个中文句子。', {
        enabledLanguages: ['en'], autoDetectLanguage: true, defaultLanguage: 'auto',
      })
      assert.equal(networkAttempts.length, 0)
      assert.ok(result.notes.length >= 1, 'expected a fallback note')
    })

    // Restore the real fetch and point every AI test at 127.0.0.1 only.
    globalThis.fetch = realFetch
    const captured: Array<{ path: string; auth: string; body: any }> = []
    const server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk) => chunks.push(chunk as Buffer))
      request.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8')
        captured.push({ path: request.url ?? '', auth: String(request.headers.authorization ?? ''), body: JSON.parse(raw) })
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ choices: [{ message: { content: 'Short answer.' } }] }))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No mock server address')
    const endpoint: LlmEndpoint = {
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
      model: 'mock-model',
      apiKey: 'local-key-PC-CANARY',
      label: 'Mock AI',
      authStyle: 'api-key',
    }

    try {
      await check('writing task caps the draft, marks truncation and drops the tail canary', async () => {
        const longText = 'word '.repeat(2000) + CANARY
        const result = await runWritingTask(endpoint, { action: 'summarize', text: longText })
        assert.equal(result.truncated, true)
        const request = captured[captured.length - 1]
        assert.equal(request.path, '/v1/chat/completions')
        assert.equal(request.auth, 'Bearer local-key-PC-CANARY')
        assert.equal(request.body.model, 'mock-model')
        const serialized = JSON.stringify(request.body)
        assert.ok(!serialized.includes(CANARY), 'tail canary must not reach the provider')
        assert.equal(request.body.messages[1].content.length, MAX_WRITING_CHARS)
      })

      await check('compact writing mode uses the smaller Light AI budget', async () => {
        const longText = 'word '.repeat(500) + CANARY
        const result = await runWritingTask(endpoint, { action: 'summarize', text: longText, compact: true })
        assert.equal(result.truncated, true)
        const request = captured[captured.length - 1]
        const serialized = JSON.stringify(request.body)
        assert.ok(!serialized.includes(CANARY), 'tail canary must not reach the provider')
        assert.equal(request.body.messages[1].content.length, LIGHT_WRITING_CHARS)
      })

      await check('chat context is capped and only loopback is contacted', async () => {
        await chatWithAi(endpoint, {
          messages: [{ role: 'user', content: 'What does this say?' }],
          text: 'word '.repeat(2000) + CANARY,
        })
        const request = captured[captured.length - 1]
        const serialized = JSON.stringify(request.body)
        assert.ok(!serialized.includes(CANARY), 'context tail canary must not reach the provider')
        const system = String(request.body.messages[0].content)
        const start = system.indexOf('"""')
        assert.ok(start >= 0, 'context block is present')
        assert.equal(system.slice(start + 3, system.indexOf('"""', start + 3)).length, MAX_CHAT_CONTEXT_CHARS)

        await chatWithAi(endpoint, {
          messages: [{ role: 'user', content: 'What does this say?' }],
          text: 'word '.repeat(500) + CANARY,
          compact: true,
        })
        const compactSystem = String(captured[captured.length - 1].body.messages[0].content)
        const compactStart = compactSystem.indexOf('"""')
        assert.equal(compactSystem.slice(compactStart + 3, compactSystem.indexOf('"""', compactStart + 3)).length, LIGHT_CHAT_CHARS)
        assert.ok(!JSON.stringify(captured[captured.length - 1].body).includes(CANARY))
      })

      await check('chat sends only the last turns: 12 normally, 6 in compact mode', async () => {
        const turns = Array.from({ length: 14 }, (_, index) => ({
          role: (index % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
          content: `turn-${index} ` + 'x'.repeat(4100) + CANARY,
        }))
        // End on a user turn.
        turns.push({ role: 'user', content: 'last question' })
        await chatWithAi(endpoint, { messages: turns, text: 'Some text.' })
        const normal = captured[captured.length - 1].body.messages as Array<{ content: string }>
        assert.equal(normal.length, 1 + 12)
        for (const message of normal.slice(1)) {
          assert.ok(message.content.length <= 4000, 'turn content is capped')
          assert.ok(!message.content.includes(CANARY), 'turn tail canary is dropped')
        }

        await chatWithAi(endpoint, { messages: turns, text: 'Some text.', compact: true })
        const compact = captured[captured.length - 1].body.messages as Array<{ content: string }>
        assert.equal(compact.length, 1 + 6)
        for (const message of compact.slice(1)) {
          assert.ok(message.content.length <= 700, 'compact turn content is capped')
          assert.ok(!message.content.includes(CANARY), 'compact turn tail canary is dropped')
        }
      })

      await check('every AI request went to the loopback mock and no other host was contacted', () => {
        assert.ok(captured.length >= 5)
        assert.ok(captured.every((item) => item.path === '/v1/chat/completions'))
      })
    } finally {
      server.close()
    }
  } finally {
    globalThis.fetch = realFetch
    rmSync(userData, { recursive: true, force: true })
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

await main()
