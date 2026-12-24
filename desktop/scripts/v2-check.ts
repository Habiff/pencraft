// Temporary verification harness for the v2.0 writing engine. Not part of the app.

import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ExtensionBridge } from '../electron/extension-bridge'
import { checkEnglishRules } from '../electron/engine/rules'
import { analyzeWriting } from '../electron/engine/analysis'
import { detectAiStyle } from '../electron/engine/ai-style'
import { checkOriginality } from '../electron/engine/originality'
import { checkAdvancedStyleRules, checkStyleGuide, countCliches } from '../electron/engine/style-rules'
import { chatCompletion, applyIssues, proofreadWithLlm, type LlmEndpoint } from '../electron/engine/llm'
import { Store, type KeyCrypto } from '../electron/engine/store'
import { chatWithAi, runWritingTask } from '../electron/engine/writing'

let passed = 0
let failed = 0

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

interface Capture {
  path: string
  headers: Record<string, string | string[] | undefined>
  body: any
}

const captures: Capture[] = []
let nextReply = 'ok'

async function main() {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk as Buffer))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      let body: any = null
      try {
        body = raw ? JSON.parse(raw) : null
      } catch {
        body = raw
      }
      const path = req.url ?? '/'
      captures.push({ path, headers: req.headers, body })
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (path.startsWith('/bad/')) {
        json(401, { error: { message: 'Invalid API key' } })
      } else if (path === '/openai/v1/chat/completions') {
        json(200, { choices: [{ message: { content: nextReply } }] })
      } else if (path === '/anthropic/v1/messages' || path === '/anthropic-key/v1/messages') {
        json(200, { content: [{ type: 'text', text: nextReply }] })
      } else if (path === '/codex/responses') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: nextReply })}\n\n`)
        res.write(
          `data: ${JSON.stringify({
            type: 'response.completed',
            response: { output: [{ content: [{ type: 'output_text', text: nextReply }] }] },
          })}\n\n`,
        )
        res.end()
      } else {
        json(404, { error: 'not found' })
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No mock server address')
  const base = `http://127.0.0.1:${address.port}`
  const last = () => captures[captures.length - 1]
  const openai: LlmEndpoint = { baseUrl: `${base}/openai/v1`, model: 'test-model', apiKey: 'key-1', label: 'Test AI', authStyle: 'api-key' }
  const anthropicOauth: LlmEndpoint = {
    baseUrl: `${base}/anthropic/v1`,
    model: 'claude-test',
    apiKey: 'tok-1',
    label: 'Claude',
    authStyle: 'anthropic-oauth',
  }
  const anthropicKey: LlmEndpoint = {
    baseUrl: `${base}/anthropic-key/v1`,
    model: 'claude-test',
    apiKey: 'sk-ant',
    label: 'Anthropic',
    provider: 'anthropic',
  }
  const codex: LlmEndpoint = {
    baseUrl: `${base}/codex`,
    model: 'gpt-5-codex',
    apiKey: 'tok-2',
    label: 'ChatGPT',
    authStyle: 'openai-codex',
    accountId: 'acct-9',
  }
  const voice = { documentTone: 'friendly' as const, messageTone: 'casual' as const, role: 'Founder', audience: 'Customers', traits: 'short sentences', sample: 'Hey team!' }
  const styleRules = [{ id: '1', from: 'utilize', to: 'use', note: '' }]

  /* ------------------------------ Analysis ------------------------------ */

  await test('analysis: counts and passive voice', () => {
    const result = analyzeWriting('The report was written by the team. It was reviewed carefully yesterday.', 'en')
    assert.equal(result.stats.sentences, 2)
    assert.ok(result.stats.words >= 11)
    assert.ok(result.stats.passiveVoice >= 1, `passive=${result.stats.passiveVoice}`)
    assert.ok(result.readability.ease !== null && result.readability.ease >= 0 && result.readability.ease <= 100)
    assert.ok(typeof result.readability.grade === 'number')
    const seconds = result.stats.readingSeconds
    assert.ok(seconds >= 1)
  })

  await test('analysis: empty text returns zeros', () => {
    const result = analyzeWriting('   ', 'en')
    assert.equal(result.stats.words, 0)
    assert.equal(result.readability.label, '—')
    assert.equal(result.tone.confidence, 0)
    assert.equal(result.advisories.length, 0)
    assert.equal(result.aiStyle.score, 0)
  })

  await test('analysis: goal changes advisories (academic vs casual)', () => {
    const text = "I don't think this approach is good enough for the report."
    const academic = analyzeWriting(text, 'en', { goal: 'academic' })
    const casual = analyzeWriting(text, 'en', { goal: 'casual' })
    assert.ok(academic.advisories.some((item) => item.key === 'contractions'))
    assert.ok(academic.advisories.some((item) => item.key === 'first-person'))
    assert.ok(!casual.advisories.some((item) => item.key === 'contractions'))
    assert.ok(!casual.advisories.some((item) => item.key === 'first-person'))
  })

  await test('analysis: long sentence threshold and adverbs', () => {
    const text =
      'This is a very long and carefully worded sentence that keeps going and going while it describes many different things in a single breath without a pause for the reader at all and finally ends here.'
    const result = analyzeWriting(text, 'en', { goal: 'general', longSentenceWords: 20 })
    assert.ok(result.stats.longSentences >= 1)
    assert.ok(result.advisories.some((item) => item.key === 'long-sentences'))
    assert.ok(result.stats.adverbs >= 2)
  })

  await test('analysis: non-English readability has no Flesch ease', () => {
    const result = analyzeWriting('Das ist ein kurzer Satz. Noch ein Satz folgt hier.', 'de')
    assert.equal(result.readability.ease, null)
    assert.equal(result.readability.grade, null)
    assert.ok(result.readability.label.length > 0)
    assert.equal(result.stats.sentences, 2)
  })

  await test('analysis: CJK full stops split sentences without spaces', () => {
    const result = analyzeWriting('这是第一句。这是第二句！第三句？', 'zh')
    assert.equal(result.stats.sentences, 3, `sentences=${result.stats.sentences}`)
    assert.ok(result.stats.words > 0)
  })

  await test('tone: casual human text beats formal', () => {
    const result = analyzeWriting("Hey! Can't make it today, my car broke down. I'll call you tonight, ok?", 'en')
    assert.ok(result.tone.key === 'casual' || result.tone.key === 'friendly', `key=${result.tone.key}`)
    assert.ok(result.tone.scores.casual > result.tone.scores.formal)
  })

  await test('tone: formal text detected', () => {
    const result = analyzeWriting(
      'Furthermore, the committee shall review the aforementioned proposal. Therefore, all representatives must submit their findings pursuant to the schedule. Consequently, the board will consider the matter accordingly.',
      'en',
    )
    assert.equal(result.tone.key, 'formal', `key=${result.tone.key} scores=${JSON.stringify(result.tone.scores)}`)
  })

  await test('ai-style: AI-like text scores higher than casual human text', () => {
    const aiText =
      "In today's fast-paced world, it is important to note that organizations must leverage robust solutions. Moreover, this comprehensive approach plays a crucial role in the ever-evolving landscape of modern work. Furthermore, seamless tools foster collaboration and unlock the potential of teams. Ultimately, transformative strategies underscore the value of meticulous planning in a dynamic environment."
    const humanText =
      "Hey, can't make it today — my car broke down on the way in. I'll call you tonight, ok? Sorry about the mess. Tell Sam I owe him a coffee. Also, my sister said she might stop by with the kids."
    const ai = detectAiStyle(aiText)
    const human = detectAiStyle(humanText)
    assert.ok(ai.score >= 45, `ai score=${ai.score} signals=${JSON.stringify(ai.signals)}`)
    assert.ok(human.score <= ai.score - 15, `ai=${ai.score} human=${human.score}`)
    assert.ok(ai.signals.length > 0)
    assert.ok(ai.caveat.toLowerCase().includes('not proof'))
    assert.equal(detectAiStyle('Too short.').label, 'Too short to estimate')
    assert.deepEqual(detectAiStyle(aiText).signals, detectAiStyle(aiText).signals)
  })

  /* ------------------------------ Originality ------------------------------ */

  await test('originality: finds a shared five-word run', () => {
    const result = checkOriginality(
      'The quick brown fox jumps over the lazy dog near the river bank.',
      'Intro text. The quick brown fox jumps over the lazy dog. More words follow here.',
    )
    assert.ok(result.matches.length === 1, `matches=${JSON.stringify(result.matches)}`)
    assert.ok(result.matches[0].words >= 5)
    assert.ok(result.matches[0].text.includes('quick brown fox'))
    assert.ok(result.coverage > 20 && result.coverage <= 100)
    assert.ok(result.note.includes('does not search the web'))
  })

  await test('originality: short or unrelated text gives zero coverage', () => {
    const short = checkOriginality('Too short.', 'The quick brown fox jumps over the lazy dog.')
    assert.equal(short.coverage, 0)
    assert.equal(short.matches.length, 0)
    const unrelated = checkOriginality(
      'Apples and oranges grow on trees in warm climates around the world.',
      'Quantum mechanics describes the behavior of particles at small scales.',
    )
    assert.equal(unrelated.coverage, 0)
    assert.equal(unrelated.matches.length, 0)
  })

  /* -------------------------------- Rules -------------------------------- */

  await test('live: background heartbeats cannot suppress the native editor', () => {
    const bridge = new ExtensionBridge({} as any)
    const client = { alive: true }
    const probe = bridge as any
    probe.client = client
    const message = (type: string, active = false) => probe.handleMessage(client, { type, active })
    message('heartbeat')
    assert.equal(bridge.isExtensionCovered('chrome.exe'), false)
    message('field-focus', true)
    assert.equal(bridge.isExtensionCovered('chrome.exe'), true)
    assert.equal(bridge.isExtensionCovered('notepad.exe'), false)
    message('field-focus', false)
    assert.equal(bridge.isExtensionCovered('chrome.exe'), false)
    message('field-focus', true)
    probe.fieldUntil = Date.now() - 1
    message('heartbeat')
    assert.equal(bridge.isExtensionCovered('chrome.exe'), false)
    message('field-focus', false)
  })

  await test('rules: preserve modal verbs and correct the dashboard contraction', () => {
    const sample = 'I recieve teh package tomorow and its going to be a big week. Me and Sarah will make sure everything is ready.'
    const fixes = checkEnglishRules(sample)
    assert.ok(fixes.some(f => f.original === 'its' && f.replacement === "it's" && sample.slice(f.start, f.end) === 'its'))
    assert.ok(!fixes.some(f => f.original === 'make'))
    for (const phrase of ['She will make plans.', 'The team could make changes.', 'They agreed to make tea.', 'The shop raised its going rate.']) {
      assert.deepEqual(checkEnglishRules(phrase), [])
    }
    assert.ok(checkEnglishRules('The fox jump over the fence.').some(f => f.replacement === 'jumps'))
  })

  await test('rules: able to maps to can/could with case', () => {
    const issues = checkAdvancedStyleRules('We are able to help. She was able to swim. Prior to the meeting, we plan.', 'en')
    assert.ok(issues.some((issue) => issue.replacement === 'can' || issue.replacement === 'Can'), JSON.stringify(issues))
    assert.ok(issues.some((issue) => issue.replacement === 'could' || issue.replacement === 'Could'))
    assert.ok(issues.some((issue) => /^before$/i.test(issue.replacement)))
    assert.ok(issues.every((issue) => issue.replacement !== issue.original))
  })

  await test('rules: clichés counted and replaced', () => {
    assert.ok(countCliches('At the end of the day, it is what it is.') >= 1)
    const issues = checkAdvancedStyleRules('At the end of the day, we circle back.', 'en')
    assert.ok(issues.some((issue) => /^ultimately$/i.test(issue.replacement)))
    assert.ok(issues.some((issue) => /^follow up$/i.test(issue.replacement)))
  })

  await test('rules: typography applies to non-English text', () => {
    const issues = checkAdvancedStyleRules('Das ist gut!! Wirklich??', 'de')
    assert.ok(issues.some((issue) => issue.original === '!!' && issue.replacement === '!'))
    assert.ok(issues.some((issue) => issue.original === '??' && issue.replacement === '?'))
  })

  await test('style guide: preferred terms, case and word boundaries', () => {
    const rules = [{ id: '1', from: 'utilize', to: 'use', note: 'Plain words' }]
    const issues = checkStyleGuide('Utilize tools. We utilize them. Reutilize is fine.', rules)
    assert.equal(issues.length, 2)
    assert.equal(issues[0].replacement, 'Use')
    assert.equal(issues[1].replacement, 'use')
    assert.equal(issues[0].category, 'Style')
    assert.ok(issues[0].note.includes('Plain words'))
    assert.equal(checkStyleGuide('Utilize tools.', [{ id: '2', from: 'utilize', to: 'utilize', note: '' }]).length, 0)
  })

  /* -------------------------------- Store -------------------------------- */

  await test('store: sanitizes new settings and records insights', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pencraft-v2-'))
    try {
      const crypto: KeyCrypto = {
        encrypt: (value) => `b64:${Buffer.from(value).toString('base64')}`,
        decrypt: (value) => Buffer.from(value.replace(/^b64:/, ''), 'base64').toString('utf8'),
      }
      const store = new Store(dir, ['en'], crypto)
      const defaults = store.getSettings()
      assert.equal(defaults.writingPreferences.categories.length, 5)
      assert.equal(defaults.writingPreferences.goal, 'general')
      assert.deepEqual(defaults.styleRules, [])
      assert.deepEqual(defaults.snippets, [])

      const updated = store.updateSettings({
        writingPreferences: { categories: ['Grammar', 'Bogus' as any], longSentenceWords: 999, goal: 'nope' as any },
        styleRules: [
          { id: 'a', from: 'utilize', to: 'use', note: '' },
          { id: 'b', from: 'Utilize', to: 'use', note: 'dup' },
          { id: 'c', from: 'same', to: 'SAME', note: '' },
          { id: 'd', from: '', to: 'x', note: '' },
          { id: 'e', from: 'e-mail', to: 'email', note: 'hyphen' },
        ],
        snippets: [
          { id: 's1', trigger: 'a', expansion: 'too short', note: '' },
          { id: 's2', trigger: 'addr', expansion: '123 Main St', note: '' },
          { id: 's3', trigger: 'has space', expansion: 'x', note: '' },
          { id: 's4', trigger: 'addr', expansion: 'duplicate', note: '' },
          { id: 's5', trigger: ';sig', expansion: 'Best, Sam', note: '' },
        ],
        voice: { documentTone: 'friendly', messageTone: 'bogus' as any, role: '  Founder  ', audience: 'Customers', traits: 'short', sample: 'Hey!' },
      })
      assert.deepEqual(updated.writingPreferences.categories, ['Grammar'])
      assert.equal(updated.writingPreferences.longSentenceWords, 50)
      assert.equal(updated.writingPreferences.goal, 'general')
      assert.equal(updated.styleRules.length, 2)
      assert.equal(updated.styleRules[1].from, 'e-mail')
      assert.equal(updated.snippets.length, 2)
      assert.equal(updated.snippets[1].trigger, ';sig')
      assert.equal(updated.voice.messageTone, 'match')
      assert.equal(updated.voice.role, 'Founder')

      store.recordCheck(120)
      store.recordCheck(80)
      store.recordFixes(2, 'Grammar')
      store.recordFixes(1, 'Spelling')
      store.recordAiAction()
      const today = store.getInsights()
      assert.equal(today.days.length, 7)
      assert.equal(today.totals.checks, 2)
      assert.equal(today.totals.fixes, 3)
      assert.equal(today.totals.words, 200)
      assert.equal(today.totals.aiActions, 1)
      assert.equal(today.streakDays, 1)
      assert.equal(today.days[6].byCategory.Grammar, 2)
      assert.equal(today.days[0].checks, 0)

      const tomorrow = store.getInsights(new Date(Date.now() + 24 * 60 * 60 * 1000))
      assert.equal(tomorrow.streakDays, 1)

      store.flushInsights()
      const reloaded = new Store(dir, ['en'], crypto)
      const again = reloaded.getSettings()
      assert.equal(again.styleRules.length, 2)
      assert.equal(again.snippets.length, 2)
      assert.equal(again.writingPreferences.categories[0], 'Grammar')
      const savedInsights = reloaded.getInsights()
      assert.equal(savedInsights.totals.fixes, 3)
      assert.equal(savedInsights.totals.words, 200)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  /* ---------------------------- Writing tools ---------------------------- */

  await test('writing: title runs, cleans fences and sends a focused request', async () => {
    nextReply = '```text\n1. First title\n2. Second title\n```'
    const result = await runWritingTask(openai, { action: 'title', text: 'Space travel is getting cheaper.' })
    assert.equal(result.text, '1. First title\n2. Second title')
    assert.equal(result.truncated, false)
    const req = last()
    assert.equal(req.path, '/openai/v1/chat/completions')
    assert.equal(req.body.model, 'test-model')
    assert.equal(req.body.messages[0].role, 'system')
    assert.equal(req.body.messages[1].role, 'user')
    assert.equal(req.body.messages[1].content, 'Space travel is getting cheaper.')
    assert.equal(req.headers.authorization, 'Bearer key-1')
  })

  await test('writing: validation errors are clear', async () => {
    await assert.rejects(() => runWritingTask(openai, { action: 'translate', text: 'Hello' }), /language you want to translate/)
    await assert.rejects(() => runWritingTask(openai, { action: 'translate', text: '', instruction: 'Spanish' }), /text to translate/)
    await assert.rejects(() => runWritingTask(openai, { action: 'email', text: '', instruction: '' }), /topic or brief/)
    await assert.rejects(() => runWritingTask(openai, { action: 'improve', text: '' }), /text in the editor/)
    await assert.rejects(() => runWritingTask(openai, { action: 'custom', text: 'Some text', instruction: '' }), /instruction first/)
  })

  await test('writing: draft, brainstorm, react and translate route the prompt correctly', async () => {
    nextReply = 'Draft body'
    await runWritingTask(openai, { action: 'draft', text: 'Points: launch on Friday', instruction: 'Email the team' })
    assert.ok(last().body.messages[1].content.includes('Brief: Email the team'))
    assert.ok(last().body.messages[1].content.includes('Notes or context from the editor'))
    await runWritingTask(openai, { action: 'brainstorm', text: 'Ideas for onboarding' })
    assert.ok(last().body.messages[1].content.includes('Text from the editor:\nIdeas for onboarding'))
    await runWritingTask(openai, { action: 'react', text: 'We need this by Monday.', instruction: 'skeptical manager' })
    assert.ok(last().body.messages[1].content.includes('Reader or audience: skeptical manager'))
    await runWritingTask(openai, { action: 'translate', text: 'Good morning', instruction: 'Spanish' })
    assert.ok(last().body.messages[1].content.includes('Target language: Spanish'))
    await runWritingTask(openai, { action: 'email', text: 'Invoice is due Friday', instruction: '' })
    assert.ok(last().body.messages[1].content.includes('Invoice is due Friday'))
  })

  await test('writing: long text sets truncated and caps the prompt', async () => {
    nextReply = 'Summary'
    const longText = 'word '.repeat(2200)
    const result = await runWritingTask(openai, { action: 'summarize', text: longText })
    assert.equal(result.truncated, true)
    assert.ok(last().body.messages[1].content.length <= 8100)
  })

  await test('writing: compact mode (Light AI) trims the prompt to fit 4,096 tokens', async () => {
    nextReply = 'Summary'
    const longText = 'word '.repeat(700)
    const result = await runWritingTask(openai, { action: 'summarize', text: longText, compact: true })
    assert.equal(result.truncated, true)
    assert.ok(last().body.messages[1].content.length <= 1900, `len=${last().body.messages[1].content.length}`)
    assert.ok(last().body.max_tokens <= 900)
    nextReply = 'Reply'
    const manyTurns = Array.from({ length: 12 }, (_, index) => ({
      role: (index % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `turn ${index} ` + 'x'.repeat(1200),
    }))
    manyTurns.push({ role: 'user', content: 'Last question' })
    await chatWithAi(openai, { messages: manyTurns, text: 'editor '.repeat(700), voice, styleRules, compact: true })
    const req = last()
    assert.equal(req.body.messages.length, 7)
    assert.ok(String(req.body.messages[0].content).length < 3500, `system=${String(req.body.messages[0].content).length}`)
    assert.ok(req.body.max_tokens <= 600)
  })

  await test('writing: voice, tone, goal and style guide reach the system prompt', async () => {
    nextReply = 'Chat answer'
    const result = await chatWithAi(openai, {
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: 'Tighten this' },
      ],
      text: 'We utilize many tools in our daily workflow.',
      context: 'document',
      voice,
      styleRules,
      goal: 'business',
    })
    assert.equal(result.reply, 'Chat answer')
    const req = last()
    assert.equal(req.body.messages.length, 4)
    assert.deepEqual(req.body.messages.slice(1).map((m: any) => m.role), ['user', 'assistant', 'user'])
    const system: string = req.body.messages[0].content
    assert.ok(system.includes('friendly and warm tone'))
    assert.ok(system.includes('The writer is Founder.'))
    assert.ok(system.includes('short sentences'))
    assert.ok(system.includes('Use "use" instead of "utilize".'))
    assert.ok(system.includes('Current text in the editor'))
    assert.ok(system.includes('Business writing'))

    await chatWithAi(openai, { messages: [{ role: 'user', content: 'Reply' }], text: 'Thanks for the note.', context: 'message', voice, styleRules })
    assert.ok(last().body.messages[0].content.includes('casual and conversational tone'))
    await assert.rejects(() => chatWithAi(openai, { messages: [] }), /Type a message first/)
    await assert.rejects(() => chatWithAi(openai, { messages: [{ role: 'user', content: '   ' }] }), /Type a message first/)
  })

  await test('writing: AI rewrite uses codex single-message input shape', async () => {
    nextReply = '1. A\n2. B'
    await runWritingTask(codex, { action: 'title', text: 'Remote teams need clear written rules.' })
    const req = last()
    assert.equal(req.path, '/codex/responses')
    assert.equal(req.headers['chatgpt-account-id'], 'acct-9')
    assert.equal(req.headers.version, '2.1.1')
    assert.equal(req.headers.authorization, 'Bearer tok-2')
    assert.ok(String(req.body.instructions).includes('writing assistant'))
    assert.equal(req.body.input.length, 1)
    assert.equal(req.body.input[0].content[0].text, 'Remote teams need clear written rules.')
    assert.equal(req.body.store, false)
  })

  await test('writing: anthropic oauth chat merges consecutive user turns', async () => {
    nextReply = 'Anthropic reply'
    const reply = await chatCompletion(anthropicOauth, {
      system: 'You help.',
      messages: [
        { role: 'user', content: 'First part.' },
        { role: 'user', content: 'Second part.' },
      ],
      maxTokens: 300,
    })
    assert.equal(reply, 'Anthropic reply')
    const req = last()
    assert.equal(req.path, '/anthropic/v1/messages')
    assert.equal(req.headers.authorization, 'Bearer tok-1')
    assert.ok(String(req.headers['anthropic-beta']).includes('oauth'))
    assert.equal(req.body.system, 'You help.')
    assert.equal(req.body.messages.length, 1)
    assert.equal(req.body.messages[0].content, 'First part.\n\nSecond part.')
    assert.equal(req.body.max_tokens, 300)
  })

  await test('writing: anthropic API key endpoint uses x-api-key', async () => {
    nextReply = 'Key reply'
    const reply = await chatCompletion(anthropicKey, { system: 'S', messages: [{ role: 'user', content: 'Hi' }] })
    assert.equal(reply, 'Key reply')
    const req = last()
    assert.equal(req.headers['x-api-key'], 'sk-ant')
    assert.equal(req.headers.authorization, undefined)
    assert.equal(req.body.messages[0].content, 'Hi')
  })

  /* ------------------------------ Proofreading ------------------------------ */

  await test('proofread: OpenAI path still produces applicable issues', async () => {
    nextReply = 'I receive the package tomorrow.'
    const original = 'I recieve teh package tomorow.'
    const result = await proofreadWithLlm(original, openai)
    assert.ok(result.issues.length >= 1)
    const fixed = applyIssues(original, result.issues, new Set(result.issues.map((issue) => issue.id)))
    assert.equal(fixed, 'I receive the package tomorrow.')
    assert.ok(result.issues.every((issue) => issue.source === 'ai'))
  })

  await test('proofread: codex SSE keeps the single-message input shape', async () => {
    nextReply = 'She can swim well.'
    const original = 'She can swims well.'
    const result = await proofreadWithLlm(original, codex)
    const req = last()
    assert.equal(req.path, '/codex/responses')
    assert.equal(req.headers.version, '2.1.1')
    assert.equal(req.body.input.length, 1)
    assert.equal(req.body.input[0].content[0].text, original)
    assert.ok(String(req.body.instructions).includes('proofreader'))
    assert.ok(result.issues.length >= 1)
    const fixed = applyIssues(original, result.issues, new Set(result.issues.map((issue) => issue.id)))
    assert.equal(fixed, 'She can swim well.')
  })

  await test('applyIssues: stale or repeated fixes do not change the text', () => {
    const text = 'I receive the package tomorrow.'
    const issue = { id: 'a:0', start: 0, end: 1, original: 'I', replacement: 'We', category: 'Grammar', message: '', severity: 'suggestion', source: 'ai' }
    const ids = new Set(['a:0'])
    const once = applyIssues(text, [issue as any], ids)
    assert.equal(once, 'We receive the package tomorrow.')
    assert.equal(applyIssues(once, [issue as any], ids), once)
    const stale = { ...issue, start: 2, end: 9, original: 'receive', replacement: 'got' }
    assert.equal(applyIssues('I recieve teh package.', [stale as any], ids), 'I recieve teh package.')
  })

  await test('proofread: too-large rewrite from the model is rejected', async () => {
    nextReply = 'Completely unrelated content that does not keep the original text at all, with many extra words added.'
    await assert.rejects(() => proofreadWithLlm('This is a short, simple sentence with one mistake.', openai), /too much/)
  })

  await test('errors: HTTP error details surface, pre-aborted calls cancel', async () => {
    const bad: LlmEndpoint = { baseUrl: `${base}/bad/v1`, model: 'm', apiKey: 'x', label: 'Bad' }
    await assert.rejects(
      () => chatCompletion(bad, { system: 'S', messages: [{ role: 'user', content: 'Hi' }] }),
      (error: unknown) => error instanceof Error && /replied 401/.test(error.message) && /Invalid API key/.test(error.message),
    )
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(
      () => chatCompletion(openai, { system: 'S', messages: [{ role: 'user', content: 'Hi' }], signal: controller.signal }),
      /cancelled/,
    )
  })

  server.close()
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

void main()
