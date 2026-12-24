import type { ModelPresetKey, ProviderPreset } from '../../shared/types'

export type TabKey = 'home' | 'write' | 'languages' | 'ai' | 'settings'

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    key: 'ollama',
    name: 'Ollama',
    tagline: 'Local models with one command',
    hint: 'Any model you have pulled, for example qwen2.5:3b, llama3.2:3b or mistral.',
    endpoint: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:3b',
    note: 'Start Ollama, then pull a model once:\nollama pull qwen2.5:3b\nPencraft uses the OpenAI-compatible endpoint on port 11434.',
  },
  {
    key: 'lmstudio',
    name: 'LM Studio',
    tagline: 'Local models with a desktop UI',
    hint: 'Use the model identifier shown in the LM Studio server tab.',
    endpoint: 'http://127.0.0.1:1234/v1',
    model: 'qwen2.5-7b-instruct',
    note: 'In LM Studio, open the Developer tab and click Start Server. Copy the model ID into the Model field.',
  },
  {
    key: 'llamacpp',
    name: 'llama.cpp',
    tagline: 'Your own GGUF server',
    hint: 'A single-model llama-server answers for any model name.',
    endpoint: 'http://127.0.0.1:8080/v1',
    model: 'local-model',
    note: 'Run llama-server with any chat model:\nllama-server -m model.gguf --port 8080\nThen test the connection below.',
  },
  {
    key: 'api',
    name: 'Any API',
    tagline: 'OpenAI-compatible cloud or self-hosted',
    hint: 'Use the base URL that ends in /v1.',
    endpoint: '',
    model: '',
    note: 'Works with OpenAI, OpenRouter, Groq, Together, vLLM, LiteLLM and other OpenAI-compatible APIs. The base URL should end in /v1.',
  },
]

export function presetFor(key: ModelPresetKey): ProviderPreset {
  return PROVIDER_PRESETS.find((preset) => preset.key === key) ?? PROVIDER_PRESETS[0]
}

export function LogoMark() {
  return (
    <span className="brand-mark" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        <path fill="currentColor" stroke="none" fillRule="evenodd" d="M2 22 5 11 15.8 2.8a3.82 3.82 0 0 1 5.4 5.4L13 19 2 22Zm2.6-2.6 6.9-2.1 2-4-2.8-2.8-4 2-2.1 6.9Z"/>
        <path d="m3.8 20.2 5-5" strokeWidth="1.6"/>
        <circle cx="9" cy="15" r="1.45" fill="currentColor" stroke="none"/>
      </svg>
    </span>
  )
}

export function Keys({ label, size = 'sm' }: { label: string; size?: 'sm' | 'md' | 'lg' }) {
  const parts = label.split(' + ')
  return (
    <span className="key-row">
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {index > 0 && <span className={`key plus${size === 'sm' ? ' sm' : ''}`}>+</span>}
          <kbd className={`key ${size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : ''}${/space|enter/i.test(part) ? ' key-space' : ''}`}>
            {part}
          </kbd>
        </span>
      ))}
    </span>
  )
}

export interface ApplicableIssue {
  start: number
  end: number
  replacement: string
  original: string
}

/**
 * Apply fixes from the right so earlier offsets stay valid. A fix is applied only
 * when the text at its range still equals the original that was flagged. This
 * keeps stale or repeated applies from corrupting the text.
 */
export function applyChecked<T extends ApplicableIssue>(text: string, issues: T[], ids?: Set<string>): { text: string; applied: T[] } {
  const chosen = issues
    .map((issue, index) => ({ issue, id: String(index) }))
    .filter((item) => !ids || ids.has(item.id))
    .sort((a, b) => b.issue.start - a.issue.start)
  let next = text
  let guard = Number.POSITIVE_INFINITY
  const applied: T[] = []
  for (const { issue } of chosen) {
    if (issue.start < 0 || issue.end > next.length || issue.end > guard || issue.start > issue.end) continue
    if (next.slice(issue.start, issue.end) !== issue.original) continue
    const changed = next.slice(0, issue.start) + issue.replacement + next.slice(issue.end)
    if (changed === next) continue
    next = changed
    guard = issue.start
    applied.push(issue)
  }
  return { text: next, applied }
}

export function applyToText(text: string, issues: ApplicableIssue[], ids?: Set<string>): string {
  return applyChecked(text, issues, ids).text
}
