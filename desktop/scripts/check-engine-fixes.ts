// Regression checks for the P3 engine-quality fixes.
// Bundle and run from desktop/:
//   npx esbuild scripts/check-engine-fixes.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.check-engine-fixes.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.check-engine-fixes.mjs

import assert from 'node:assert/strict'
import { join } from 'node:path'

import { BuiltinChecker } from '../electron/engine/checker'
import { LanguageManager } from '../electron/engine/language-manager'
import { checkAdvancedStyleRules } from '../electron/engine/style-rules'

let passed = 0
let failed = 0

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.stack || error.message : String(error)}`)
  }
}

const resources = join(process.cwd(), 'resources')
const languages = new LanguageManager(resources, '/tmp/pencraft-engine-fixes-data')
const checker = new BuiltinChecker(languages)

const EN = {
  enabledLanguages: ['en'],
  autoDetectLanguage: false,
  defaultLanguage: 'en',
  language: 'en',
}

async function english(text: string) {
  return checker.check(text, EN)
}

function pairs(issues: Array<{ original: string; replacement: string; category: string }>) {
  return issues.map((issue) => `${issue.original}=>${issue.replacement} [${issue.category}]`)
}

async function main() {
  /* ----------------------------- Deterministic rules ----------------------------- */

  await test('rules: untill, adress and Your welcome are corrected', () => {
    const issues = checkAdvancedStyleRules('Please send it untill tomorrow to the adress below. Your welcome to join.', 'en')
    const got = pairs(issues)
    assert.ok(got.includes('untill=>until [Spelling]'), got.join(' | '))
    assert.ok(got.includes('adress=>address [Spelling]'), got.join(' | '))
    assert.ok(got.includes('Your=>You\'re [Grammar]'), got.join(' | '))
  })

  await test('rules: "your welcome email" is not treated as "you\'re welcome"', () => {
    const issues = checkAdvancedStyleRules('Please read your welcome email before the call.', 'en')
    assert.ok(!issues.some((issue) => issue.replacement.toLowerCase() === "you're"), pairs(issues).join(' | '))
  })

  /* ------------------------- Priority over Harper suggestions ------------------------- */

  await test('checker: deterministic rules win over Harper for the same span', async () => {
    const unique = await english('The report is very unique in its approach.')
    assert.ok(unique.issues.some((issue) => issue.original.toLowerCase() === 'very unique' && issue.replacement.toLowerCase() === 'unique' && issue.category === 'Clarity'), pairs(unique.issues).join(' | '))
    assert.ok(!unique.issues.some((issue) => /special/i.test(issue.replacement)), pairs(unique.issues).join(' | '))

    const espresso = await english('I would like an expresso, please.')
    assert.ok(espresso.issues.some((issue) => issue.original.toLowerCase() === 'expresso' && issue.replacement.toLowerCase() === 'espresso'), pairs(espresso.issues).join(' | '))
    assert.ok(!espresso.issues.some((issue) => issue.original.toLowerCase() === 'expresso' && /^express$/i.test(issue.replacement)), pairs(espresso.issues).join(' | '))

    const alot = await english('We had alot of fun.')
    assert.ok(alot.issues.some((issue) => issue.original.toLowerCase() === 'alot' && issue.replacement.toLowerCase() === 'a lot' && issue.category === 'Spelling'), pairs(alot.issues).join(' | '))
  })

  await test('checker: top suggestions for common typos are fixed', async () => {
    const until = await english('The backup ran untill 3 a.m.')
    assert.ok(until.issues.some((issue) => issue.original === 'untill' && issue.replacement === 'until'), pairs(until.issues).join(' | '))
    const address = await english('Please resend it to the wrong adress.')
    assert.ok(address.issues.some((issue) => issue.original === 'adress' && issue.replacement === 'address'), pairs(address.issues).join(' | '))
    const welcome = await english('Your welcome to join the call.')
    assert.ok(welcome.issues.some((issue) => issue.original === 'Your' && issue.replacement === "You're" && issue.category === 'Grammar'), pairs(welcome.issues).join(' | '))
  })

  /* -------------------------------- Non-prose noise -------------------------------- */

  await test('checker: realistic identifiers, paths and abbreviations are not flagged', async () => {
    const clean = [
      'We deployed commit a1b2c3d and monitored the error rate for an hour.',
      'Invoice INV-2041 totals $1,250.00 and is due on 2027-01-15.',
      'Order SKU-88421 shipped from warehouse WH-7 on 2027-02-11.',
      'The configuration file is located at /etc/pencraft/config.json, and the service reads it at startup.',
      'The new index reduces the query time from 480 ms to 35 ms on the sample data.',
      'The contributor guide explains how to run the typecheck, the build, and the test suite.',
      "Hey! Can't make it today, my car broke down on the way in. I'll call you tonight, ok?",
      'Hi Priya, thank you for the quick reply. I have attached the notes from our call.',
      'Use the code `teh recieve` literally in the example.',
      'See https://example.com/recieve/teh and write to hello@example.com about it.',
      'The API returns JSON over HTTPS and the SQL query checks a CSV export.',
    ]
    for (const text of clean) {
      const result = await english(text)
      assert.deepEqual(result.issues, [], `${text} -> ${pairs(result.issues).join(' | ')}`)
    }
  })

  await test('checker: real typos and grammar slips still get flagged', async () => {
    const start = await english('Teh quick brown fox jump over the lazy dog.')
    const startPairs = pairs(start.issues)
    assert.ok(startPairs.some((item) => item.startsWith('Teh=>The [Spelling]')), startPairs.join(' | '))
    assert.ok(startPairs.some((item) => item.startsWith('jump=>jumps [Grammar]')), startPairs.join(' | '))

    const mid = await english('I recieve teh package tomorow.')
    const midOriginals = mid.issues.map((issue) => issue.original.toLowerCase())
    for (const typo of ['recieve', 'teh', 'tomorow']) {
      assert.ok(midOriginals.includes(typo), `${typo} missing from ${pairs(mid.issues).join(' | ')}`)
    }
  })

  await test('checker: protected spans do not hide a typo right beside them', async () => {
    const result = await english('Order INV-2041 was recieved late.')
    const got = pairs(result.issues)
    assert.ok(got.some((item) => item.startsWith('recieved=>received [Spelling]')), got.join(' | '))
    assert.ok(!got.some((item) => /INV/i.test(item)), got.join(' | '))
  })

  await test('checker: harmful punctuation, code identifiers, titles and names are not flagged', async () => {
    const clean = [
      'Our script exports a CSV file with columns for date, amount and currency.',
      'The parser, the scheduler and the storage layer are tested.',
      'I have copied Mr. Novak on this message so he has the latest version.',
      'Ngozi and Siobhan presented the findings to Xiaojun and Priyanka.',
      'Call getUserProfile(userId, includeRoles) and store the result in the cache.',
      'Set the timeoutMs value to 1500 and call fetchJson with the new options.',
      'Update the snake_case key in config.yaml and restart the worker.',
      'The researcher received a DOI for the paper in 2024.',
    ]
    for (const text of clean) {
      const result = await english(text)
      assert.deepEqual(result.issues, [], `${text} -> ${pairs(result.issues).join(' | ')}`)
    }
  })

  await test('checker: common English misspellings get the right suggestion', async () => {
    const cases: Array<[string, string, string]> = [
      ['I am writting to confirm the shipment.', 'writting', 'writing'],
      ['Let me know if thier are questions.', 'thier', 'there'],
      ['I have thier address on file.', 'thier', 'their'],
      ['I hope it will be usefull for your team.', 'usefull', 'useful'],
      ['We need to alocate the cost.', 'alocate', 'allocate'],
      ['It took six monthes.', 'monthes', 'months'],
      ['The study found a strong corelation.', 'corelation', 'correlation'],
      ['It covers quantative studies.', 'quantative', 'quantitative'],
      ['The branch name matchs the pattern.', 'matchs', 'matches'],
      ['I realy enjoyed the movie.', 'realy', 'really'],
      ['Could you pass me them books on the shelf?', 'them', 'those'],
    ]
    for (const [text, original, replacement] of cases) {
      const result = await english(text)
      assert.ok(result.issues.some((issue) => issue.original === original && issue.replacement === replacement), `${text} -> ${pairs(result.issues).join(' | ')}`)
    }
  })

  await test('checker: agreement, do-support, there is, to much and less rules are narrow', async () => {
    const cases: Array<[string, string, string]> = [
      ['The report did not seen the light of day.', 'seen', 'see'],
      ['The author argue that the method works.', 'argue', 'argues'],
      ['The findings is clear.', 'is', 'are'],
      ['Everyone love a good story.', 'love', 'loves'],
      ['These functions needs a review.', 'needs', 'need'],
      ['The instructions says to restart.', 'says', 'say'],
      ['Our tests covers the parser and the storage layer.', 'covers', 'cover'],
      ['There is a few problems left.', 'is', 'are'],
      ['The cake was delicious, but we ate to much of it.', 'to', 'too'],
      ['We have less chairs than before.', 'less', 'fewer'],
    ]
    for (const [text, original, replacement] of cases) {
      const result = await english(text)
      assert.ok(result.issues.some((issue) => issue.original === original && issue.replacement === replacement), `${text} -> ${pairs(result.issues).join(' | ')}`)
    }
    for (const text of [
      'The limitations of this study include the short follow-up period and small sample size.',
      'We need access to much of the data before the audit.',
      'The series covers both methods in detail.',
    ]) {
      const result = await english(text)
      assert.deepEqual(result.issues, [], `${text} -> ${pairs(result.issues).join(' | ')}`)
    }
  })

  /* ---------------------------------- German pack ---------------------------------- */

  await test('spelling: German capitalized nouns are checked mid-sentence', async () => {
    const result = await checker.check('Wir treffen uns morgen um zehn Urh im Büro.', {
      enabledLanguages: ['de'],
      autoDetectLanguage: false,
      defaultLanguage: 'de',
      language: 'de',
    })
    const got = pairs(result.issues)
    assert.ok(got.some((item) => /^Urh=>Uhr \[Spelling\]$/i.test(item)), got.join(' | '))
    assert.equal(result.issues.length, 1, got.join(' | '))

    for (const [text, wrong, right] of [
      ['Die Kinder spielen im Gartn hinter dem Haus.', 'Gartn', 'Garten'],
      ['Meine Schwester arbeitet in einem kleinen Resturant.', 'Resturant', 'Restaurant'],
      ['Das Früstück ist fertig und der Kaffee ist heiß.', 'Früstück', 'Frühstück'],
    ] as const) {
      const res = await checker.check(text, {
        enabledLanguages: ['de'],
        autoDetectLanguage: false,
        defaultLanguage: 'de',
        language: 'de',
      })
      // Detection is the contract here; suggestion quality is tracked separately in the corpus report.
      assert.ok(res.issues.some((issue) => issue.original === wrong && Boolean(issue.replacement)), `${text} -> ${pairs(res.issues).join(' | ')} (expected to flag ${wrong}, ideally ${right})`)
    }
  })

  await test('spelling: an unsupported language still returns the fallback note, not issues', async () => {
    const result = await checker.check('你好，这是一个中文句子。', {
      enabledLanguages: ['en', 'zh'],
      autoDetectLanguage: false,
      defaultLanguage: 'zh',
      language: 'zh',
    })
    assert.equal(result.issues.length, 0)
    assert.ok(result.notes.some((note) => /no offline dictionary/i.test(note)), result.notes.join(' | '))
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
