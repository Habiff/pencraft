// OpenAI-compatible client used both for the bundled light model and for any
// endpoint the user connects (Ollama, LM Studio, llama.cpp, hosted APIs).

import type { Issue, IssueCategory, IssueSource } from '../../shared/types'
import { detectLanguage } from './detection'
import { diffRewrite } from './diff'
import { dedupeIssues, issueId, type RawIssue } from './rules'

export const MAX_AI_CHARS = 3000
const CHUNK_CHARS = 1600
const REQUEST_TIMEOUT_MS = 45_000

export interface LlmEndpoint {
  baseUrl: string
  model: string
  apiKey?: string
  label: string
  provider?: string
}

/** Anthropic's API is not OpenAI-compatible: it uses x-api-key and /messages. */
export function isAnthropicEndpoint(baseUrl: string, provider?: string): boolean {
  if (provider === 'anthropic') return true
  try {
    const host = new URL(baseUrl).hostname.toLowerCase()
    return host === 'anthropic.com' || host.endsWith('.anthropic.com')
  } catch {
    return false
  }
}

export function normalizeBaseUrl(raw: string): string {
  let value = raw.trim().replace(/\/+$/, '')
  if (!value) return ''
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`
  value = value.replace(/\/chat\/completions$/i, '')
  try {
    const url = new URL(value)
    if (url.pathname === '/' || url.pathname === '') url.pathname = '/v1'
    return url.toString().replace(/\/+$/, '')
  } catch {
    return value.replace(/\/+$/, '')
  }
}

function headers(apiKey?: string): Record<string, string> {
  const out: Record<string, string> = { 'Content-Type': 'application/json' }
  const key = (apiKey ?? '').trim()
  if (key) out.Authorization = `Bearer ${key}`
  return out
}

function anthropicHeaders(apiKey?: string): Record<string, string> {
  const out: Record<string, string> = { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' }
  const key = (apiKey ?? '').trim()
  if (key) out['x-api-key'] = key
  return out
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const json = (await response.json()) as { error?: string | { message?: string }; message?: string }
    const detail = typeof json.error === 'string' ? json.error : json.error?.message ?? json.message
    if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 180)
  } catch {
    // Not JSON; fall through.
  }
  return ''
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

function connectionError(error: unknown, baseUrl: string): Error {
  if (isAbort(error)) return new Error('The model server took too long to answer.')
  if (error instanceof TypeError) return new Error(`Could not reach ${baseUrl}. Check that the server is running.`)
  return error instanceof Error ? error : new Error('Could not reach the model server.')
}

export async function testConnection(
  rawBaseUrl: string,
  apiKey?: string,
  provider?: string,
): Promise<{ models: string[] }> {
  const base = normalizeBaseUrl(rawBaseUrl)
  if (!base) throw new Error('Add a base URL first.')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 7000)
  try {
    let response: Response
    const authHeaders = isAnthropicEndpoint(base, provider) ? anthropicHeaders(apiKey) : headers(apiKey)
    try {
      response = await fetch(`${base}/models`, { method: 'GET', headers: authHeaders, signal: controller.signal })
    } catch (error) {
      throw connectionError(error, base)
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response)
      throw new Error(`The server replied ${response.status}${detail ? `: ${detail}` : ''}.`)
    }
    const raw = await response.text()
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      throw new Error('The server answered, but not like an OpenAI-compatible API. Check that the base URL ends in /v1.')
    }
    const data = json && typeof json === 'object' ? (json as { data?: unknown }).data : undefined
    if (!Array.isArray(data)) throw new Error('The /models response was not an OpenAI-compatible model list. Check the base URL.')
    const models = data
      .map((item) => (item && typeof item === 'object' ? (item as { id?: unknown }).id : null))
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
    return { models }
  } finally {
    clearTimeout(timeout)
  }
}

const SYSTEM_PROMPT = `You are Pencraft, a careful proofreader. Correct only spelling, grammar, punctuation and clear wording mistakes in the user's text. Keep the same language, tone, meaning and line breaks. Do not translate, explain, answer questions, add quotes, or add new information. Return only the corrected text, with no extra words before or after it.`

function cleanModelText(raw: string): string {
  let text = raw.trim()
  text = text.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '').replace(/\n?```\s*$/, '')
  text = text.replace(/^(?:corrected text|corrected version|proofread text|output|result)\s*:\s*/i, '')
  return text.trim()
}

function extractAnthropicContent(json: unknown): string {
  const record = json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  const blocks = record?.content
  if (!Array.isArray(blocks)) return ''
  return blocks
    .map((block) => {
      if (!block || typeof block !== 'object') return ''
      const item = block as { type?: unknown; text?: unknown }
      return item.type === 'text' && typeof item.text === 'string' ? item.text : ''
    })
    .join('')
}

function extractContent(json: unknown): string {
  const record = json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  const choices = record?.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const message = (choices[0] as { message?: { content?: unknown } })?.message
  const content = message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
      .join('')
  }
  return ''
}

function splitChunks(text: string, limit: number): Array<{ text: string; offset: number }> {
  const chunks: Array<{ text: string; offset: number }> = []
  let pos = 0
  while (pos < text.length) {
    let end = Math.min(text.length, pos + limit)
    if (end < text.length) {
      const window = text.slice(pos, end)
      let cut = window.lastIndexOf('\n\n')
      if (cut < limit * 0.45) {
        const sentence = /[.!?。！？]\s/g
        let match: RegExpExecArray | null
        let lastSentence = -1
        while ((match = sentence.exec(window)) !== null) lastSentence = match.index + match[0].length
        cut = lastSentence >= limit * 0.4 ? lastSentence : cut
      }
      if (cut < limit * 0.45) cut = window.lastIndexOf('\n')
      if (cut < limit * 0.45) cut = window.lastIndexOf(' ')
      if (cut < limit * 0.35) cut = -1
      if (cut >= 0) end = pos + cut + (window[cut] === '\n' || window[cut] === ' ' ? 1 : 0)
    }
    chunks.push({ text: text.slice(pos, end), offset: pos })
    pos = end
  }
  return chunks
}

function cancelledError(): Error {
  return Object.assign(new Error('The AI check was cancelled.'), { name: 'AbortError' })
}

async function requestCorrection(text: string, endpoint: LlmEndpoint, externalSignal?: AbortSignal): Promise<string> {
  const base = normalizeBaseUrl(endpoint.baseUrl)
  if (!base) throw new Error('Add a base URL first.')
  if (!endpoint.model.trim()) throw new Error('Add a model name first.')
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', onAbort, { once: true })
  }
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const maxTokens = Math.min(1100, Math.max(256, Math.ceil(text.length / 2.2) + 96))
  const anthropic = isAnthropicEndpoint(base, endpoint.provider)
  try {
    let response: Response
    try {
      response = await fetch(anthropic ? `${base}/messages` : `${base}/chat/completions`, {
        method: 'POST',
        headers: anthropic ? anthropicHeaders(endpoint.apiKey) : headers(endpoint.apiKey),
        signal: controller.signal,
        body: JSON.stringify(
          anthropic
            ? {
                model: endpoint.model.trim(),
                max_tokens: maxTokens,
                temperature: 0,
                system: SYSTEM_PROMPT,
                messages: [{ role: 'user', content: text }],
              }
            : {
                model: endpoint.model.trim(),
                messages: [
                  { role: 'system', content: SYSTEM_PROMPT },
                  { role: 'user', content: text },
                ],
                temperature: 0,
                max_tokens: maxTokens,
                stream: false,
              },
        ),
      })
    } catch (error) {
      throw connectionError(error, base)
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response)
      throw new Error(`The model server replied ${response.status}${detail ? `: ${detail}` : ''}.`)
    }
    const json = (await response.json().catch(() => null)) as unknown
    const errorMessage = (json as { error?: { message?: string } } | null)?.error?.message
    if (typeof errorMessage === 'string' && errorMessage.trim()) throw new Error(errorMessage.trim().slice(0, 200))
    const content = anthropic ? extractAnthropicContent(json) : extractContent(json)
    if (!content.trim()) throw new Error('The model returned an empty answer. Check the model name and try again.')
    return cleanModelText(content)
  } catch (error) {
    if (externalSignal?.aborted) throw cancelledError()
    if (isAbort(error)) throw new Error('The model took too long to answer. Try a smaller model or use the built-in checks.')
    throw error
  } finally {
    clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', onAbort)
  }
}

function classifyChange(original: string, replacement: string): IssueCategory {
  const word = /^[\p{L}\p{M}'’\-]+$/u
  return word.test(original.trim()) && word.test(replacement.trim()) ? 'Spelling' : 'Grammar'
}

function toAiIssues(raw: RawIssue[], source: IssueSource): Issue[] {
  return raw.map((issue) => ({ ...issue, source, id: issueId(source, issue) }))
}

export interface LlmCheckResult {
  issues: Issue[]
  truncated: boolean
  durationMs: number
}

export async function proofreadWithLlm(
  text: string,
  endpoint: LlmEndpoint,
  options: { maxChars?: number; signal?: AbortSignal } = {},
): Promise<LlmCheckResult> {
  const started = Date.now()
  if (!text.trim()) return { issues: [], truncated: false, durationMs: 0 }
  if (options.signal?.aborted) throw cancelledError()
  const maxChars = Math.min(options.maxChars ?? MAX_AI_CHARS, MAX_AI_CHARS)
  const truncated = text.length > maxChars
  const slice = text.slice(0, maxChars)
  const chunks = splitChunks(slice, CHUNK_CHARS)
  const collected: RawIssue[] = []

  for (const chunk of chunks) {
    if (options.signal?.aborted) throw cancelledError()
    const corrected = await requestCorrection(chunk.text, endpoint, options.signal)
    if (options.signal?.aborted) throw cancelledError()
    const originalTrim = chunk.text.trim()
    if (!originalTrim) continue
    if (!corrected.trim()) throw new Error('The model returned an empty answer. Check the model name and try again.')
    const originalLen = originalTrim.replace(/\s+/g, '').length
    const correctedLen = corrected.replace(/\s+/g, '').length
    if (originalLen > 12 && (correctedLen < originalLen * 0.55 || correctedLen > originalLen * 1.75)) {
      throw new Error('The model changed the text too much, so its suggestions were discarded.')
    }
    const diff = diffRewrite(chunk.text, corrected, `Suggested by ${endpoint.label}.`, 'Grammar', 'ai')
    if (originalLen > 40 && diff.similarity < 0.35) {
      throw new Error('The model rewrote too much of the text, so its suggestions were discarded.')
    }
    // Small models sometimes translate instead of correcting. Discard those answers.
    if (originalLen > 28) {
      const source = detectLanguage(chunk.text)
      const target = detectLanguage(corrected)
      const sourceConfident = source.confidence !== 'low'
      const targetConfident = target.confidence !== 'low'
      if (
        sourceConfident &&
        targetConfident &&
        source.code.split('-')[0] !== target.code.split('-')[0]
      ) {
        throw new Error('The model changed the language of the text, so its suggestions were discarded.')
      }
    }
    for (const issue of diff.issues) {
      collected.push({
        ...issue,
        start: issue.start + chunk.offset,
        end: issue.end + chunk.offset,
        category: classifyChange(issue.original, issue.replacement),
      })
    }
  }

  const fixed = dedupeIssues(collected).slice(0, 30)
  return { issues: toAiIssues(fixed, 'ai'), truncated, durationMs: Date.now() - started }
}

/** Keep the built-in list intact except where the model already covers it. */
export function mergeIssues(builtin: Issue[], ai: Issue[]): Issue[] {
  if (ai.length === 0) return builtin
  const keptBuiltin = builtin.filter((item) => !ai.some((other) => item.start < other.end && item.end > other.start))
  return [...ai, ...keptBuiltin].sort((a, b) => a.start - b.start || b.end - a.end - (a.end - a.start))
}

export function applyIssues(text: string, issues: Issue[], selectedIds: Set<string>): string {
  const chosen = issues.filter((issue) => selectedIds.has(issue.id)).sort((a, b) => b.start - a.start)
  let next = text
  let guard = Number.POSITIVE_INFINITY
  for (const issue of chosen) {
    if (issue.end > next.length || issue.start < 0 || issue.start > issue.end) continue
    if (issue.end > guard) continue
    next = next.slice(0, issue.start) + issue.replacement + next.slice(issue.end)
    guard = issue.start
  }
  return next
}
