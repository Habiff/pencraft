export interface SentenceSpan { start: number; end: number }
export interface SentenceIssueLike { id: string; start: number; end: number; replacement: string }
export function sentenceSpans(text: string): SentenceSpan[]
export function sentenceForIssue(text: string, issue: SentenceIssueLike): SentenceSpan
export function sentenceIssues<T extends SentenceIssueLike>(
  text: string, issues: T[], issue: T,
): { span: SentenceSpan; issues: T[] }
export function fixedSentenceText(text: string, span: SentenceSpan, issues: SentenceIssueLike[]): string
