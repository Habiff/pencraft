// Engine smoke tests. Run with:
//   npx esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=scripts/.smoke.mjs --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.smoke.mjs
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { BuiltinChecker } from '../electron/engine/checker'
import { LanguageManager } from '../electron/engine/language-manager'
import { applyIssues, mergeIssues, normalizeBaseUrl, proofreadWithLlm, testConnection } from '../electron/engine/llm'
import { detectLanguage } from '../electron/engine/detection'

const resources = join(process.cwd(), 'resources')
const userData = '/tmp/pencraft-smoke-data'
rmSync(userData, { recursive: true, force: true })
const languages = new LanguageManager(resources, userData)
const checker = new BuiltinChecker(languages)
const enabled = ['en', 'en-GB', 'es', 'fr', 'de', 'pt', 'it', 'nl']
const options = { enabledLanguages: enabled, autoDetectLanguage: true, defaultLanguage: 'auto' }

function show(label: string, result: Awaited<ReturnType<BuiltinChecker['check']>>) {
  console.log(`\n== ${label} | ${result.language.code} (${result.language.name}, ${result.language.confidence}, pack=${result.language.hasPack})`)
  if (result.notes.length) console.log('notes:', result.notes.join(' | '))
  for (const issue of result.issues.slice(0, 12)) {
    console.log(`  [${issue.category}] ${JSON.stringify(issue.original)} -> ${JSON.stringify(issue.replacement)} | ${issue.note.slice(0, 70)}`)
  }
  console.log(`  total: ${result.issues.length}`)
}

const english = 'Hi Maya,\n\nThanks for sending the launch plan over. I wanted to reach out in order to confirm the dates. We recieve the final assets tomorow, and its going to be a big week for the team.\n\nMe and Sarah will make sure everything is ready before Thursday. Let me know if you have any questions.'
show('English', await checker.check(english, options))
show('Spanish', await checker.check('Hola, yo a sido muy bueno conmigo, pero no puedo ir porque tengo mucho trabajo. De el modo en que lo veo, esto es un buena idea.', options))
show('French', await checker.check("Je suis aller au magasin hier et j'ai acheter des pommes. C'est tres bon. Il à mangé une pomme a cause de toi.", options))
show('German', await checker.check('Das ist ein gute Idee, ich habe das Buch gelesen und es war sehr spannend. Ich freue mich über deine Antwort.', options))
show('Portuguese', await checker.check('Eu quero comprar um presente para minha mãe. Ela a muito tempo não recebe uma visita.', options))
show('Italian', await checker.check('Questo e stato un bel giorno. Qual\'è il tuo nome? Io o fatto il possibile.', options))
show('Dutch', await checker.check('Het word een mooie dag vandaag. Ik denk dat hij morgen komt.', options))
show('Russian', await checker.check('Привет, как дела? Я хочу проверить этот текст на русском языке.', options))
show('Ukrainian', await checker.check('Привіт, як справи? Я хочу перевірити цей текст українською мовою.', options))
show('Chinese', await checker.check('你好，这是一个中文句子。', options))
show('Japanese', await checker.check('こんにちは、これは日本語の文章です。', options))
show('Korean', await checker.check('안녕하세요, 이것은 한국어 문장입니다.', options))
show('Arabic', await checker.check('مرحبا، كيف حالك اليوم؟ هذا نص عربي للاختبار.', options))
show('French', await checker.check("Je suis aller au magasin hier et j'ai acheter des pommes. C'est tres bon. Il à mangé une pomme a cause de toi.", options))

console.log('\nDetection checks:')
for (const sample of [
  'The quick brown fox jumps over the lazy dog.',
  'Hola, ¿cómo estás? Muchas gracias por tu ayuda.',
  'Bonjour, je suis très content de vous voir aujourd’hui.',
  'Guten Morgen, ich habe heute viel zu tun.',
  'Olá, eu quero comprar um presente para minha mãe.',
  'Ciao, come stai? Io sono molto contento di vederti.',
  'Hallo, ik ben blij dat je er bent vandaag.',
  'Привет, как дела сегодня?',
  'Привіт, як справи сьогодні?',
  'Merhaba, bugün nasılsın? Çok teşekkür ederim.',
  'Xin chào, hôm nay bạn có khỏe không?',
  'שלום, מה שלומך היום?',
  'سلام, حال شما چطور است؟',
  'Γεια σου, τι κάνεις σήμερα;',
  'Dzień dobry, jak się masz dzisiaj?',
  'Dobrý den, jak se máte dnes?',
  'Hej, hur mår du idag?',
  'Jeg har det bra, takk for at du spør.',
]) {
  const d = detectLanguage(sample, enabled)
  console.log(`  ${d.code.padEnd(5)} ${d.confidence.padEnd(6)} score=${d.score.toFixed(1)} | ${sample.slice(0, 44)}`)
}

console.log('\nPack download/remove test (Indonesian, small pack):')
const mgr2 = new LanguageManager(resources, '/tmp/pencraft-smoke-downloads')
try {
  await mgr2.download('id', (p) => process.stdout.write(`\r  progress ${p.progress}%   `))
  console.log('\n  installed:', mgr2.isInstalled('id'))
  const check2 = new BuiltinChecker(mgr2)
  const idRes = await check2.check('Saya mau pergi ke pasar untuk membeli buah apel dan sayur.', { enabledLanguages: ['en', 'id'], autoDetectLanguage: true, defaultLanguage: 'auto' })
  console.log('  detected:', idRes.language.code, 'spelling issues:', idRes.issues.map((i) => `${i.original}->${i.replacement}`).slice(0, 5))
  await mgr2.remove('id')
  console.log('  removed:', !mgr2.isInstalled('id'))
} catch (error) {
  console.log('  download test failed:', error)
}

console.log('\nCaseless-script spelling test (Hindi, Arabic, Thai):')
for (const [code, sample, expectIssue] of [
  ['hi', 'भारतत एक देश है और मैं यहाँ रहता हूँ।', true],
  ['ar', 'هذا نص عرببي للاختبار السريع.', true],
  ['th', 'สวัสดีครับ วันนี้อากาศดีมาก ผมชอบกินข้าวผัด', false],
] as const) {
  try {
    await mgr2.download(code, () => {})
    const checkCaseless = new BuiltinChecker(mgr2)
    const res = await checkCaseless.check(sample, { enabledLanguages: ['en', code], autoDetectLanguage: true, defaultLanguage: 'auto' })
    const spelling = res.issues
      .filter((issue) => issue.category === 'Spelling')
      .map((issue) => `${issue.original}->${issue.replacement}`)
      .slice(0, 4)
    const ok = expectIssue ? spelling.length > 0 : spelling.length === 0
    console.log(`  ${code}: detected=${res.language.code} spelling=${spelling.join(', ') || 'NONE'} ${ok ? 'OK' : 'FAIL'}`)
    if (!ok) process.exitCode = 1
    await mgr2.remove(code)
  } catch (error) {
    process.exitCode = 1
    console.log(`  ${code} test failed:`, error)
  }
}

console.log('\nLLM test against local llama-server:')
const base = normalizeBaseUrl(`http://127.0.0.1:${process.env.PENCRAFT_TEST_PORT || '3940'}`)
try {
  const models = await testConnection(base)
  console.log('  connection ok, models:', models.models.length)
  const endpoint = { baseUrl: base, model: 'pencraft-light', label: 'Pencraft Light' }
  for (const text of [
    'I recieve teh package tomorow and its going to be a big week. Me and Sarah will make sure everything is ready.',
    "Je suis aller au magasin hier et j'ai acheter des pommes. C'est tres bon.",
    'Yo a sido muy bueno conmigo, pero no puedo ir porque tengo mucho trabajo.',
    'Das ist ein gute Idee, ich habe das Buch gelesen und es war sehr spannend.',
    'This sentence is already correct and needs no changes.',
  ]) {
    const t0 = Date.now()
    try {
      const res = await proofreadWithLlm(text, endpoint)
      console.log(`  ${Date.now() - t0}ms truncated=${res.truncated} issues=${res.issues.length}`)
      for (const issue of res.issues) console.log(`    [${issue.category}] ${JSON.stringify(issue.original)} -> ${JSON.stringify(issue.replacement)}`)
      if (text.startsWith('I recieve')) {
        const builtin = await checker.check(text, options)
        const merged = mergeIssues(builtin.issues, res.issues)
        console.log('  merged issues:', merged.length, '| final:', JSON.stringify(applyIssues(text, merged, new Set(merged.map((i) => i.id)))))
      }
    } catch (error) {
      console.log(`  LLM check failed after ${Date.now() - t0}ms:`, error instanceof Error ? error.message : error)
    }
  }
} catch (error) {
  console.log('  LLM connection failed:', error instanceof Error ? error.message : error)
}
