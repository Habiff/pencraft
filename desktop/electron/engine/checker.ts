// Runs the offline spelling and grammar checks and picks the language.

import type { CheckResponse, DetectionResult, Issue, IssueCategory, StyleRule, WritingGoal } from '../../shared/types'
import { analyzeWriting } from './analysis'
import { languageName } from './catalog'
import { detectLanguage } from './detection'
import { checkEnglish } from './english'
import type { LanguageManager } from './language-manager'
import { asIssues, checkClarityRules, checkEnglishRules, checkGrammarRules, checkUniversalRules, dedupeIssues, type RawIssue } from './rules'
import { checkSpelling } from './spelling'
import { checkAdvancedStyleRules, checkStyleGuide } from './style-rules'
import type { TeamsModule } from '../teams'

// Spans that are not prose: URLs, emails, file paths, inline code and tokens
// that mix letters with digits (invoice codes, commit SHAs, sizes such as
// "5MB"). English rules and Harper must not rewrite them as if they were words.
const NON_PROSE_PATTERNS: RegExp[] = [
  /https?:\/\/[^\s<>"'`]+/gi,
  /\bwww\.[^\s<>"'`]+/gi,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /(?:^|(?<=[\s("'`]))(?:[A-Za-z]:\\|~?\/|\.{1,2}\/)[^\s,;:!?)"'`]+/g,
  /`[^`\n]+`/g,
  /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9_-]*\b/g,
  // camelCase / PascalCase identifiers such as userId, timeoutMs, fetchJson, GitHub.
  /\b(?:[a-z]+(?:[A-Z][a-z0-9]*)+|[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+)\b/g,
  // snake_case keys and names.
  /\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b/g,
  // File names with a known code or document extension (config.yaml, notes.md).
  /\b[\w-]+\.(?:ya?ml|jsonl?|toml|ini|conf|cfg|md|txt|csv|tsv|log|lock|mjs|cjs|js|jsx|tsx|ts|py|go|rs|kt|java|rb|php|cs|cpp|cc|hpp|h|sh|ps1|bat|cmd|scss|css|html?|xml|sql|env)\b/gi,
]

function nonProseRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (const pattern of NON_PROSE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      if (match.index === undefined) continue
      ranges.push([match.index, match.index + match[0].length])
    }
  }
  return ranges
}

function overlapsRanges(issue: RawIssue, ranges: Array<[number, number]>): boolean {
  return ranges.some(([start, end]) => issue.start < end && issue.end > start)
}

export interface CheckOptions {
  enabledLanguages: string[]
  autoDetectLanguage: boolean
  defaultLanguage: string
  /** Overrides automatic detection when set. */
  language?: string
  /** Categories that may produce suggestions. Defaults to all categories. */
  categories?: IssueCategory[]
  /** User style guide: preferred terms. */
  styleRules?: StyleRule[]
  goal?: WritingGoal
  longSentenceWords?: number
}

export interface ResolvedLanguage extends DetectionResult {
  /** Language code used for grammar/spelling (dialect fallback applied). */
  engineCode: string
  installed: boolean
}

export class BuiltinChecker {
  constructor(private readonly languages: LanguageManager, private readonly teams?: TeamsModule) {}

  isUsable(code: string, enabled: string[]): boolean {
    if (code === 'en' || code === 'en-GB') return enabled.includes('en') || enabled.includes('en-GB')
    return enabled.includes(code) && this.languages.isInstalled(code)
  }

  resolveLanguage(text: string, options: CheckOptions): ResolvedLanguage {
    const enabled = options.enabledLanguages
    let code: string
    let source: DetectionResult['source']
    let confidence: DetectionResult['confidence'] = 'high'
    let engineCode: string
    let hasPack = false

    if (options.language) {
      code = options.language
      source = 'manual'
    } else if (!options.autoDetectLanguage && options.defaultLanguage && options.defaultLanguage !== 'auto') {
      code = options.defaultLanguage
      source = 'manual'
    } else {
      const detected = detectLanguage(text, enabled)
      code = detected.code
      confidence = detected.confidence
      source = 'auto'
    }

    if (code === 'en' || code === 'en-GB') {
      if (enabled.includes('en-GB') && (code === 'en-GB' || !enabled.includes('en'))) {
        engineCode = 'en-GB'
        hasPack = true
      } else if (enabled.includes('en')) {
        engineCode = 'en'
        hasPack = true
      } else {
        engineCode = 'en'
        hasPack = false
      }
    } else {
      engineCode = code
      hasPack = enabled.includes(code) && this.languages.isInstalled(code)
    }

    if (source === 'auto' && !hasPack && code === 'en' && (enabled.includes('en-GB') || enabled.includes('en'))) {
      // Detected English even when only one dialect is enabled.
      engineCode = enabled.includes('en-GB') && !enabled.includes('en') ? 'en-GB' : 'en'
      hasPack = true
    }

    return {
      code,
      name: languageName(code),
      confidence,
      source,
      hasPack,
      engineCode,
      installed: code === 'en' || code === 'en-GB' || this.languages.isInstalled(code),
    }
  }

  private hintFor(language: ResolvedLanguage): string | null {
    if (language.hasPack) return null
    if (language.code === 'en' || language.code === 'en-GB') {
      return 'English is turned off in Languages. Turn it on for offline grammar and spelling.'
    }
    if (language.code === 'zh' || language.code === 'ja' || language.code === 'ur' || language.code === 'mr') {
      return `${language.name} has no offline dictionary yet. Connect the local AI to check it, or use the spacing rules.`
    }
    if (language.installed) {
      return `${language.name} was detected. Turn on its language pack to check spelling offline.`
    }
    return `${language.name} was detected. Download its language pack in Pencraft to check spelling offline.`
  }

  async check(text: string, options: CheckOptions): Promise<CheckResponse> {
    if (!text.trim()) {
      const language = this.resolveLanguage(text, options)
      return {
        language: { code: language.code, name: language.name, confidence: language.confidence, source: language.source, hasPack: language.hasPack },
        issues: [],
        notes: [],
        analysis: analyzeWriting('', language.engineCode, { goal: options.goal, longSentenceWords: options.longSentenceWords }),
      }
    }

    const language = this.resolveLanguage(text, options)
    const codes = [language.engineCode, language.code]
    const strong: RawIssue[] = []
    const soft: RawIssue[] = []
    const universal: RawIssue[] = []
    const notes: string[] = []

    try {
      if (language.engineCode === 'en' || language.engineCode === 'en-GB') {
        if (language.hasPack) strong.push(...(await checkEnglish(text, language.engineCode)))
        strong.push(...checkEnglishRules(text))
      } else {
        // Non-English packs: Hunspell spelling + language-specific rules.
        for (const code of codes) {
          strong.push(...checkGrammarRules(text, code))
        }
        if (language.hasPack) {
          try {
            const checker = await this.languages.getSpellChecker(language.engineCode)
            strong.push(...checkSpelling(text, checker, language.engineCode))
          } catch {
            notes.push(`The ${language.name} dictionary could not be loaded. Try downloading it again.`)
          }
        }
      }
      soft.push(...checkClarityRules(text, language.engineCode))
      soft.push(...checkAdvancedStyleRules(text, language.engineCode))
      universal.push(...checkUniversalRules(text, language.engineCode))
    } catch (error) {
      notes.push(error instanceof Error ? error.message : 'The offline checker hit an unexpected problem.')
    }

    const hint = this.hintFor(language)
    if (hint) notes.unshift(hint)

    const guide = checkStyleGuide(text, options.styleRules)
    const categories = new Set<IssueCategory>(options.categories ?? ['Spelling', 'Grammar', 'Clarity', 'Style', 'Tone'])
    const teamIssues = this.teams?.check(text) ?? []
    const dictionary = this.teams?.dictionary()
    const isEnglish = language.engineCode === 'en' || language.engineCode === 'en-GB'
    // For English, deterministic Pencraft phrase and word-choice rules win over
    // Harper when both describe the same span (for example “very unique” and
    // “alot”). Non-prose spans (paths, codes, URLs) are left alone.
    const prose = isEnglish
      ? (() => {
          const ranges = nonProseRanges(text)
          return [...soft, ...strong, ...universal].filter((issue) => !overlapsRanges(issue, ranges))
        })()
      : [...strong, ...soft, ...universal]
    const combined = [...teamIssues, ...guide, ...prose].filter((issue) =>
      categories.has(issue.category) && (issue.category !== 'Spelling' || !dictionary?.has(issue.original.toLowerCase())),
    )
    const unique = dedupeIssues(combined)
    // Remove duplicates with identical replacement at the same position that
    // can appear when two rules describe the same fix.
    const seen = new Set<string>()
    const filtered = unique.filter((issue) => {
      const key = `${issue.start}:${issue.end}:${issue.replacement}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })

    const issues: Issue[] = asIssues(filtered, 'builtin').slice(0, 80)
    const analysis = analyzeWriting(text, language.engineCode, {
      goal: options.goal,
      longSentenceWords: options.longSentenceWords,
    })
    return {
      language: {
        code: language.code,
        name: language.name,
        confidence: language.confidence,
        source: language.source,
        hasPack: language.hasPack,
      },
      issues,
      notes,
      analysis,
    }
  }
}
