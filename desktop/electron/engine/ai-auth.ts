// Account sign-in for AI providers. Users sign in through their browser instead
// of pasting an API key:
//   - GitHub Copilot: GitHub device flow, then the Copilot API token.
//   - Claude (Anthropic): OAuth (PKCE), code pasted from the Claude page.
//   - ChatGPT (OpenAI): OAuth (PKCE) with a local callback on 127.0.0.1.
// Tokens stay in the main process and are stored encrypted by the Store.
// Requests go only to the provider the user signed in to.

import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { AccountProvider, AuthPending } from '../../shared/types'
import type { LlmEndpoint } from './llm'

export const COPILOT_CLIENT_ID = 'Iv1.b507a08c87ecfe98'
export const ANTHROPIC_CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'
export const OPENAI_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann'

export interface AuthEndpoints {
  copilotDeviceCode: string
  copilotToken: string
  copilotUser: string
  copilotApiToken: string
  copilotApi: string
  anthropicAuthorize: string
  anthropicToken: string
  anthropicApi: string
  anthropicRedirect: string
  openaiAuthorize: string
  openaiToken: string
  openaiApi: string
  openaiCallbackPorts: number[]
}

export const DEFAULT_ENDPOINTS: AuthEndpoints = {
  copilotDeviceCode: 'https://github.com/login/device/code',
  copilotToken: 'https://github.com/login/oauth/access_token',
  copilotUser: 'https://api.github.com/user',
  copilotApiToken: 'https://api.github.com/copilot_internal/v2/token',
  copilotApi: 'https://api.githubcopilot.com',
  anthropicAuthorize: 'https://claude.com/cai/oauth/authorize',
  anthropicToken: 'https://platform.claude.com/v1/oauth/token',
  anthropicApi: 'https://api.anthropic.com/v1',
  anthropicRedirect: 'https://platform.claude.com/oauth/code/callback',
  openaiAuthorize: 'https://auth.openai.com/oauth/authorize',
  openaiToken: 'https://auth.openai.com/oauth/token',
  openaiApi: 'https://chatgpt.com/backend-api/codex',
  openaiCallbackPorts: [1455, 1457],
}

/** Plain account data kept only inside the main process and the encrypted store. */
export interface AccountTokens {
  provider: AccountProvider
  account: string
  model: string
  models: string[]
  accessToken: string
  refreshToken: string
  expiresAt: number
  accountId: string
}

export interface AccountAuthDeps {
  openExternal: (url: string) => void
  onTokens: (tokens: AccountTokens) => void
  onState: (pending: AuthPending | null, error: string) => void
  endpoints?: Partial<AuthEndpoints>
}

interface PendingFlow {
  provider: AccountProvider
  flow: 'device' | 'browser' | 'code'
  verifier: string
  state: string
  deviceCode: string
  intervalMs: number
  expiresAt: number
  cancelled: boolean
  server: Server | null
  redirectUri: string
}

const PROVIDER_NAMES: Record<AccountProvider, string> = {
  copilot: 'GitHub Copilot',
  anthropic: 'Claude',
  openai: 'ChatGPT',
}

export function isAccountProvider(value: unknown): value is AccountProvider {
  return value === 'copilot' || value === 'anthropic' || value === 'openai'
}

export function accountProviderName(provider: AccountProvider): string {
  return PROVIDER_NAMES[provider]
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function base64url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function makePkce(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(48))
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text()
    try {
      const json = JSON.parse(text) as { error?: string | { message?: string }; error_description?: string; message?: string }
      const detail =
        typeof json.error === 'string'
          ? json.error_description || json.error
          : json.error?.message ?? json.error_description ?? json.message
      if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 180)
    } catch {
      if (text.trim()) return text.trim().slice(0, 180)
    }
  } catch {
    // Not readable; fall through.
  }
  return ''
}

function looksNonChat(id: string): boolean {
  return /embed|embedding|whisper|tts|audio|speech|realtime|transcribe|moderation|dall-e|dalle|sora|veo|imagen|image|rerank|guard|safeguard|classifier/i.test(id)
}

function pickModel(provider: AccountProvider, models: string[]): string {
  const usable = models.filter((model) => model && !looksNonChat(model))
  const list = usable.length > 0 ? usable : models
  const prefer: Record<AccountProvider, string[]> = {
    copilot: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini', 'gpt-4o', 'gpt-4.1', 'claude-haiku', 'gemini-flash', 'claude-sonnet', 'gpt-5'],
    anthropic: ['sonnet', 'haiku', 'opus'],
    openai: ['codex-mini', 'mini', 'codex', 'gpt-5', 'gpt-4'],
  }
  for (const hint of prefer[provider]) {
    const lower = hint.toLowerCase()
    const match = list.find((model) => model.toLowerCase().includes(lower))
    if (match) return match
  }
  return list[0] ?? ''
}

function uniqueStrings(values: unknown[], limit = 60): string[] {
  const out: string[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const item = value.trim()
    if (!item || out.includes(item)) continue
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

/* ------------------------------ Copilot ------------------------------ */

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `token ${token}`,
    Accept: 'application/json',
    'X-GitHub-Api-Version': '2025-04-01',
    'User-Agent': 'Pencraft',
  }
}

function copilotHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'Copilot-Integration-Id': 'vscode-chat',
    'Editor-Version': 'vscode/1.104.0',
    'Editor-Plugin-Version': 'copilot-chat/0.26.0',
    'X-GitHub-Api-Version': '2025-04-01',
    'User-Agent': 'Pencraft',
  }
}

export async function startCopilotDevice(endpoints: AuthEndpoints): Promise<{
  deviceCode: string
  userCode: string
  verificationUrl: string
  intervalMs: number
  expiresAt: number
}> {
  const response = await fetch(endpoints.copilotDeviceCode, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Pencraft' },
    body: new URLSearchParams({ client_id: COPILOT_CLIENT_ID, scope: 'read:user user:email' }).toString(),
  })
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok || !json || typeof json.device_code !== 'string' || typeof json.user_code !== 'string') {
    const detail = json && typeof json.error_description === 'string' ? json.error_description : ''
    throw new Error(detail || `GitHub did not start the Copilot sign-in (${response.status}).`)
  }
  const verificationUrl =
    typeof json.verification_uri === 'string' && json.verification_uri.startsWith('https://')
      ? json.verification_uri
      : 'https://github.com/login/device'
  return {
    deviceCode: json.device_code,
    userCode: json.user_code,
    verificationUrl,
    intervalMs: Math.max(5, Number(json.interval) || 5) * 1000,
    expiresAt: Date.now() + Math.max(300, Number(json.expires_in) || 900) * 1000,
  }
}

export async function fetchCopilotToken(githubToken: string, endpoints: AuthEndpoints): Promise<{ token: string; expiresAt: number }> {
  const response = await fetch(endpoints.copilotApiToken, { headers: githubHeaders(githubToken) })
  const json = (await response.json().catch(() => null)) as { token?: unknown; expires_at?: unknown; message?: string } | null
  if (!response.ok || !json || typeof json.token !== 'string') {
    const detail = json && typeof json.message === 'string' ? json.message : ''
    throw new Error(
      detail
        ? `GitHub Copilot: ${detail}`
        : 'GitHub did not allow Copilot access for this account. Check that your GitHub plan includes Copilot.',
    )
  }
  const seconds = Number(json.expires_at)
  const expiresAt = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Date.now() + 20 * 60 * 1000
  return { token: json.token, expiresAt }
}

export async function listCopilotModels(copilotToken: string, endpoints: AuthEndpoints): Promise<string[]> {
  const response = await fetch(`${endpoints.copilotApi}/models`, { headers: copilotHeaders(copilotToken) })
  if (!response.ok) {
    const detail = await readErrorDetail(response)
    throw new Error(`Could not list Copilot models (${response.status}${detail ? `: ${detail}` : ''}).`)
  }
  const json = (await response.json().catch(() => null)) as { data?: unknown[] } | null
  const items = Array.isArray(json?.data) ? json.data : []
  const ids: unknown[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      ids.push(item)
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as { id?: unknown; capabilities?: { type?: unknown } }
    const kind = record.capabilities?.type
    if (typeof kind === 'string' && kind !== 'chat') continue
    ids.push(record.id)
  }
  return uniqueStrings(ids)
}

async function finishCopilot(githubToken: string, endpoints: AuthEndpoints): Promise<AccountTokens> {
  let login = ''
  try {
    const response = await fetch(endpoints.copilotUser, { headers: githubHeaders(githubToken) })
    const json = (await response.json().catch(() => null)) as { login?: unknown } | null
    if (response.ok && json && typeof json.login === 'string') login = json.login
  } catch {
    // The login name is only a label; the Copilot token below is the real check.
  }
  const copilot = await fetchCopilotToken(githubToken, endpoints)
  const models = await listCopilotModels(copilot.token, endpoints)
  if (models.length === 0) {
    throw new Error('Signed in to GitHub, but Copilot did not list a model. Check that your plan includes Copilot.')
  }
  return {
    provider: 'copilot',
    account: login || 'GitHub account',
    model: pickModel('copilot', models),
    models,
    accessToken: copilot.token,
    refreshToken: githubToken,
    expiresAt: copilot.expiresAt,
    accountId: '',
  }
}

/* ------------------------------ Claude ------------------------------ */

export function buildAnthropicAuthUrl(endpoints: AuthEndpoints, challenge: string, state: string): string {
  const params = new URLSearchParams({
    code: 'true',
    client_id: ANTHROPIC_CLIENT_ID,
    response_type: 'code',
    redirect_uri: endpoints.anthropicRedirect,
    scope: 'user:inference user:profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })
  return `${endpoints.anthropicAuthorize}?${params.toString()}`
}

function anthropicApiHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'anthropic-version': '2023-06-01',
    'anthropic-beta': 'oauth-2025-04-20',
  }
}

async function listAnthropicModels(accessToken: string, endpoints: AuthEndpoints): Promise<string[]> {
  const response = await fetch(`${endpoints.anthropicApi}/models?limit=100`, { headers: anthropicApiHeaders(accessToken) })
  if (!response.ok) {
    const detail = await readErrorDetail(response)
    throw new Error(`Could not list Claude models (${response.status}${detail ? `: ${detail}` : ''}).`)
  }
  const json = (await response.json().catch(() => null)) as { data?: Array<{ id?: unknown }> } | null
  const items = Array.isArray(json?.data) ? json.data : []
  return uniqueStrings(items.map((item) => item?.id))
}

function anthropicAccountLabel(json: Record<string, unknown>): string {
  const account = json.account && typeof json.account === 'object' ? (json.account as Record<string, unknown>) : null
  for (const value of [account?.email_address, account?.email, json.email]) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return 'Claude account'
}

export async function exchangeAnthropicCode(
  endpoints: AuthEndpoints,
  codeInput: string,
  verifier: string,
  expectedState: string,
): Promise<AccountTokens> {
  const raw = codeInput.trim()
  if (!raw) throw new Error('Paste the code shown on the Claude page first.')
  const parts = raw.split('#')
  const code = parts[0].trim()
  const returnedState = (parts[1] ?? '').trim()
  if (!code) throw new Error('Paste the code shown on the Claude page first.')
  if (returnedState && expectedState && returnedState !== expectedState) {
    throw new Error('That code belongs to a different sign-in attempt. Start the sign-in again.')
  }
  const response = await fetch(endpoints.anthropicToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: ANTHROPIC_CLIENT_ID,
      code,
      state: returnedState || expectedState,
      redirect_uri: endpoints.anthropicRedirect,
      code_verifier: verifier,
    }),
  })
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok || !json || typeof json.access_token !== 'string') {
    const detail = json ? readJsonDetail(json) : ''
    throw new Error(detail || `Claude did not allow the sign-in (${response.status}).`)
  }
  const accessToken = json.access_token
  const refreshToken = typeof json.refresh_token === 'string' ? json.refresh_token : ''
  const expiresIn = Number(json.expires_in)
  const models = await listAnthropicModels(accessToken, endpoints)
  if (models.length === 0) throw new Error('Signed in to Claude, but no model was listed for this account.')
  return {
    provider: 'anthropic',
    account: anthropicAccountLabel(json),
    model: pickModel('anthropic', models),
    models,
    accessToken,
    refreshToken,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
    accountId: '',
  }
}

function readJsonDetail(json: Record<string, unknown>): string {
  const error = json.error
  if (typeof error === 'string') {
    const desc = json.error_description
    return `${error}${typeof desc === 'string' && desc ? `: ${desc}` : ''}`.slice(0, 180)
  }
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message.slice(0, 180)
  }
  for (const key of ['error_description', 'message']) {
    const value = json[key]
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 180)
  }
  return ''
}

/* ------------------------------ ChatGPT ------------------------------ */

export function buildOpenAiAuthUrl(
  endpoints: AuthEndpoints,
  challenge: string,
  state: string,
  redirectUri: string,
): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: OPENAI_CLIENT_ID,
    redirect_uri: redirectUri,
    scope: 'openid profile email offline_access api.connectors.read api.connectors.invoke',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    id_token_add_organizations: 'true',
    codex_cli_simplified_flow: 'true',
    originator: 'pencraft',
  })
  return `${endpoints.openaiAuthorize}?${params.toString()}`
}

export function parseOpenAiIdToken(idToken: string): { accountId: string; email: string } {
  try {
    const parts = idToken.split('.')
    if (parts.length < 2) return { accountId: '', email: '' }
    const payload = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    const json = JSON.parse(payload) as Record<string, unknown>
    const auth = json['https://api.openai.com/auth']
    const record = auth && typeof auth === 'object' ? (auth as Record<string, unknown>) : null
    return {
      accountId: typeof record?.chatgpt_account_id === 'string' ? record.chatgpt_account_id : '',
      email: typeof json.email === 'string' ? json.email : '',
    }
  } catch {
    return { accountId: '', email: '' }
  }
}

function openAiHeaders(accessToken: string, accountId: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'chatgpt-account-id': accountId,
    originator: 'pencraft',
    'User-Agent': 'Pencraft/1.3.0',
  }
}

export async function listOpenAiModels(accessToken: string, accountId: string, endpoints: AuthEndpoints): Promise<string[]> {
  const response = await fetch(`${endpoints.openaiApi}/models?client_version=1.3.0`, {
    headers: openAiHeaders(accessToken, accountId),
  })
  if (!response.ok) {
    const detail = await readErrorDetail(response)
    throw new Error(`Could not list ChatGPT models (${response.status}${detail ? `: ${detail}` : ''}).`)
  }
  const json = (await response.json().catch(() => null)) as unknown
  let items: unknown[] = []
  if (Array.isArray(json)) items = json
  else if (json && typeof json === 'object') {
    const record = json as { models?: unknown; data?: unknown }
    if (Array.isArray(record.models)) items = record.models
    else if (Array.isArray(record.data)) items = record.data
  }
  const ids: unknown[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      ids.push(item)
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as { slug?: unknown; id?: unknown; name?: unknown }
    ids.push(record.slug ?? record.id ?? record.name)
  }
  return uniqueStrings(ids)
}

async function readOpenAiTokenResponse(response: Response): Promise<Record<string, unknown>> {
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok || !json || typeof json.access_token !== 'string') {
    const detail = json ? readJsonDetail(json) : await readErrorDetail(response)
    throw new Error(detail || `OpenAI did not allow the sign-in (${response.status}).`)
  }
  return json
}

export async function exchangeOpenAiCode(
  endpoints: AuthEndpoints,
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<AccountTokens> {
  const response = await fetch(endpoints.openaiToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: OPENAI_CLIENT_ID,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
  })
  const json = await readOpenAiTokenResponse(response)
  const accessToken = json.access_token as string
  const refreshToken = typeof json.refresh_token === 'string' ? json.refresh_token : ''
  const idToken = typeof json.id_token === 'string' ? json.id_token : ''
  const claims = parseOpenAiIdToken(idToken)
  const fallback = claims.accountId ? claims : parseOpenAiIdToken(accessToken)
  const accountId = claims.accountId || fallback.accountId
  if (!accountId) throw new Error('OpenAI did not return a ChatGPT account. Sign in with a ChatGPT account.')
  const expiresIn = Number(json.expires_in)
  const models = await listOpenAiModels(accessToken, accountId, endpoints)
  if (models.length === 0) throw new Error('Signed in to ChatGPT, but no model was listed for this account.')
  return {
    provider: 'openai',
    account: claims.email || fallback.email || 'ChatGPT account',
    model: pickModel('openai', models),
    models,
    accessToken,
    refreshToken,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
    accountId,
  }
}

/* ------------------------------ Refresh ------------------------------ */

/** Refresh an expired access token. Returns the updated token bag. */
export async function refreshAccountTokens(
  tokens: AccountTokens,
  endpoints: AuthEndpoints = DEFAULT_ENDPOINTS,
): Promise<AccountTokens> {
  if (tokens.provider === 'copilot') {
    if (!tokens.refreshToken) throw new Error('Copilot sign-in expired. Sign in again.')
    const copilot = await fetchCopilotToken(tokens.refreshToken, endpoints)
    return { ...tokens, accessToken: copilot.token, expiresAt: copilot.expiresAt }
  }
  if (tokens.provider === 'anthropic') {
    if (!tokens.refreshToken) throw new Error('Claude sign-in expired. Sign in again.')
    const response = await fetch(endpoints.anthropicToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
        client_id: ANTHROPIC_CLIENT_ID,
      }),
    })
    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok || !json || typeof json.access_token !== 'string') {
      const detail = json ? readJsonDetail(json) : await readErrorDetail(response)
      throw new Error(detail || 'Claude sign-in expired. Sign in again.')
    }
    const expiresIn = Number(json.expires_in)
    return {
      ...tokens,
      accessToken: json.access_token,
      refreshToken: typeof json.refresh_token === 'string' && json.refresh_token ? json.refresh_token : tokens.refreshToken,
      expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
    }
  }
  if (!tokens.refreshToken) throw new Error('ChatGPT sign-in expired. Sign in again.')
  const response = await fetch(endpoints.openaiToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
      client_id: OPENAI_CLIENT_ID,
    }).toString(),
  })
  const json = await readOpenAiTokenResponse(response)
  const idToken = typeof json.id_token === 'string' ? json.id_token : ''
  const claims = parseOpenAiIdToken(idToken)
  const expiresIn = Number(json.expires_in)
  return {
    ...tokens,
    accessToken: json.access_token as string,
    refreshToken: typeof json.refresh_token === 'string' && json.refresh_token ? json.refresh_token : tokens.refreshToken,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
    accountId: claims.accountId || tokens.accountId,
    account: claims.email || tokens.account,
  }
}

/** True when the access token is missing or about to expire. */
export function accountNeedsRefresh(tokens: AccountTokens): boolean {
  return !tokens.accessToken || (tokens.expiresAt > 0 && tokens.expiresAt - 60_000 <= Date.now())
}

/** Build the LLM endpoint for a signed-in account. */
export function accountEndpoint(tokens: AccountTokens, endpoints: AuthEndpoints = DEFAULT_ENDPOINTS): LlmEndpoint {
  if (tokens.provider === 'copilot') {
    return {
      baseUrl: endpoints.copilotApi,
      model: tokens.model,
      apiKey: tokens.accessToken,
      label: `Copilot · ${tokens.model}`,
      provider: 'copilot',
      authStyle: 'copilot',
    }
  }
  if (tokens.provider === 'anthropic') {
    return {
      baseUrl: endpoints.anthropicApi,
      model: tokens.model,
      apiKey: tokens.accessToken,
      label: `Claude · ${tokens.model}`,
      provider: 'anthropic',
      authStyle: 'anthropic-oauth',
    }
  }
  return {
    baseUrl: endpoints.openaiApi,
    model: tokens.model,
    apiKey: tokens.accessToken,
    label: `ChatGPT · ${tokens.model}`,
    provider: 'openai-oauth',
    authStyle: 'openai-codex',
    accountId: tokens.accountId,
  }
}

/* ------------------------------ Flow manager ------------------------------ */

export class AccountAuth {
  private readonly endpoints: AuthEndpoints
  private pending: PendingFlow | null = null

  constructor(private readonly deps: AccountAuthDeps) {
    this.endpoints = { ...DEFAULT_ENDPOINTS, ...(deps.endpoints ?? {}) }
  }

  private newFlow(provider: AccountProvider, flow: PendingFlow['flow'], verifier: string, state: string): PendingFlow {
    return {
      provider,
      flow,
      verifier,
      state,
      deviceCode: '',
      intervalMs: 5000,
      expiresAt: Date.now() + 10 * 60 * 1000,
      cancelled: false,
      server: null,
      redirectUri: '',
    }
  }

  /** Start a sign-in. The browser opens, and the result arrives through onTokens. */
  async start(provider: AccountProvider): Promise<{ ok: boolean; error?: string }> {
    this.cancel()
    try {
      if (provider === 'copilot') await this.startCopilot()
      else if (provider === 'anthropic') this.startAnthropic()
      else await this.startOpenAi()
      return { ok: true }
    } catch (error) {
      this.cancel()
      const message = errorMessage(error, 'The sign-in could not start.')
      this.deps.onState(null, message)
      return { ok: false, error: message }
    }
  }

  /** Finish a code-based sign-in (Claude) with the code the user pasted. */
  async complete(provider: AccountProvider, code: string): Promise<{ ok: boolean; error?: string }> {
    const flow = this.pending
    if (provider !== 'anthropic') {
      return { ok: false, error: provider === 'copilot' || provider === 'openai' ? 'Finish the sign-in in your browser. This window updates by itself.' : 'Unknown sign-in.' }
    }
    if (!flow || flow.provider !== 'anthropic') {
      return { ok: false, error: 'Start the Claude sign-in first, then paste the code.' }
    }
    try {
      const tokens = await exchangeAnthropicCode(this.endpoints, code, flow.verifier, flow.state)
      if (this.pending !== flow || flow.cancelled) return { ok: false, error: 'The sign-in was cancelled.' }
      this.pending = null
      this.deps.onState(null, '')
      this.deps.onTokens(tokens)
      return { ok: true }
    } catch (error) {
      const message = errorMessage(error, 'Claude did not accept that code. Start the sign-in again.')
      return { ok: false, error: message }
    }
  }

  cancel(): void {
    const flow = this.pending
    if (!flow) return
    flow.cancelled = true
    this.pending = null
    this.closeServer(flow)
    this.deps.onState(null, '')
  }

  dispose(): void {
    const flow = this.pending
    if (flow) {
      flow.cancelled = true
      this.pending = null
      this.closeServer(flow)
    }
  }

  private closeServer(flow: PendingFlow) {
    if (!flow.server) return
    const server = flow.server
    flow.server = null
    try {
      server.close()
    } catch {
      // ignore
    }
  }

  private failPending(flow: PendingFlow, message: string) {
    if (this.pending !== flow) return
    this.pending = null
    this.closeServer(flow)
    this.deps.onState(null, message)
  }

  private publishPending(flow: PendingFlow, pending: AuthPending) {
    if (this.pending !== flow) return
    this.deps.onState(pending, '')
  }

  /* ----- Copilot device flow ----- */

  private async startCopilot() {
    const device = await startCopilotDevice(this.endpoints)
    const flow = this.newFlow('copilot', 'device', '', '')
    flow.deviceCode = device.deviceCode
    flow.intervalMs = device.intervalMs
    flow.expiresAt = device.expiresAt
    this.pending = flow
    this.publishPending(flow, {
      provider: 'copilot',
      flow: 'device',
      userCode: device.userCode,
      verificationUrl: device.verificationUrl,
    })
    this.deps.openExternal(device.verificationUrl)
    void this.pollCopilot(flow)
  }

  private async pollCopilot(flow: PendingFlow) {
    while (this.pending === flow && !flow.cancelled && Date.now() < flow.expiresAt) {
      const wait = Math.max(1000, Math.min(flow.intervalMs, 20_000))
      await delay(wait)
      if (this.pending !== flow || flow.cancelled) return
      let response: Response
      try {
        response = await fetch(this.endpoints.copilotToken, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Pencraft' },
          body: new URLSearchParams({
            client_id: COPILOT_CLIENT_ID,
            device_code: flow.deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          }).toString(),
        })
      } catch {
        continue
      }
      const json = (await response.json().catch(() => null)) as Record<string, unknown> | null
      if (this.pending !== flow || flow.cancelled) return
      if (json && typeof json.access_token === 'string') {
        try {
          const tokens = await finishCopilot(json.access_token, this.endpoints)
          if (this.pending !== flow || flow.cancelled) return
          this.pending = null
          this.deps.onState(null, '')
          this.deps.onTokens(tokens)
        } catch (error) {
          this.failPending(flow, errorMessage(error, 'Copilot sign-in did not finish.'))
        }
        return
      }
      const error = json && typeof json.error === 'string' ? json.error : ''
      if (error === 'authorization_pending') continue
      if (error === 'slow_down') {
        flow.intervalMs = Math.min(20_000, flow.intervalMs + 5000)
        continue
      }
      if (error === 'access_denied') {
        this.failPending(flow, 'GitHub sign-in was cancelled.')
        return
      }
      if (error === 'expired_token') {
        this.failPending(flow, 'The GitHub sign-in code expired. Start again.')
        return
      }
      if (error) {
        const description = typeof json?.error_description === 'string' ? json.error_description : ''
        this.failPending(flow, description || `GitHub sign-in failed: ${error}`)
        return
      }
      if (!response.ok) {
        const detail = json ? readJsonDetail(json) : await readErrorDetail(response)
        this.failPending(flow, detail || `GitHub sign-in failed (${response.status}).`)
        return
      }
    }
    if (this.pending === flow && !flow.cancelled) {
      this.failPending(flow, 'The GitHub sign-in code expired. Start again.')
    }
  }

  /* ----- Claude code flow ----- */

  private startAnthropic() {
    const { verifier, challenge } = makePkce()
    const state = base64url(randomBytes(16))
    const flow = this.newFlow('anthropic', 'code', verifier, state)
    this.pending = flow
    const url = buildAnthropicAuthUrl(this.endpoints, challenge, state)
    this.publishPending(flow, { provider: 'anthropic', flow: 'code', userCode: '', verificationUrl: url })
    this.deps.openExternal(url)
  }

  /* ----- ChatGPT browser flow ----- */

  private async startOpenAi() {
    const { verifier, challenge } = makePkce()
    const state = base64url(randomBytes(16))
    const listener = await this.listenForOpenAi(state)
    const flow = this.newFlow('openai', 'browser', verifier, state)
    flow.server = listener.server
    flow.redirectUri = listener.redirectUri
    this.pending = flow
    const url = buildOpenAiAuthUrl(this.endpoints, challenge, state, listener.redirectUri)
    this.publishPending(flow, { provider: 'openai', flow: 'browser', userCode: '', verificationUrl: url })
    this.deps.openExternal(url)
  }

  private listenForOpenAi(state: string): Promise<{ server: Server; redirectUri: string }> {
    return new Promise((resolve, reject) => {
      const ports = this.endpoints.openaiCallbackPorts.length > 0 ? this.endpoints.openaiCallbackPorts : [1455]
      let index = 0
      const tryNext = () => {
        if (index >= ports.length) {
          reject(new Error('Could not open a local port for ChatGPT sign-in (1455 or 1457 is busy). Close the app that uses it and try again.'))
          return
        }
        const port = ports[index++]
        const server = createServer((req, res) => {
          try {
            const url = new URL(req.url ?? '/', 'http://127.0.0.1')
            if (url.pathname !== '/auth/callback') {
              res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
              res.end('Not found')
              return
            }
            const code = url.searchParams.get('code') ?? ''
            const gotState = url.searchParams.get('state') ?? ''
            const error = url.searchParams.get('error') ?? ''
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            if (code && !error && this.pending?.provider === 'openai' && this.pending.state === gotState) {
              res.end(
                '<!doctype html><meta charset="utf-8"><title>Pencraft</title><body style="font-family:system-ui;padding:40px;line-height:1.5"><h2>Sign-in complete</h2><p>You can close this tab and return to Pencraft.</p></body>',
              )
            } else {
              res.end(
                '<!doctype html><meta charset="utf-8"><title>Pencraft</title><body style="font-family:system-ui;padding:40px;line-height:1.5"><h2>Sign-in did not finish</h2><p>Close this tab and try again from Pencraft.</p></body>',
              )
            }
            const active = this.pending
            if (!active || active.provider !== 'openai' || active.server !== server) return
            if (error) {
              const description = url.searchParams.get('error_description')
              this.failPending(active, description || 'ChatGPT sign-in was cancelled.')
              return
            }
            if (!code || gotState !== state) {
              this.failPending(active, 'ChatGPT sign-in returned an unexpected answer. Start again.')
              return
            }
            void this.finishOpenAi(active, server, code)
          } catch {
            try {
              res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
              res.end('Sign-in failed. Return to Pencraft and try again.')
            } catch {
              // ignore
            }
          }
        })
        server.once('error', (err: NodeJS.ErrnoException) => {
          try {
            server.close()
          } catch {
            // ignore
          }
          if (err.code === 'EADDRINUSE') {
            tryNext()
            return
          }
          reject(new Error('Could not start the local sign-in listener. Try again.'))
        })
        server.listen(port, '127.0.0.1', () => {
          const address = server.address() as AddressInfo | null
          const actualPort = address && typeof address === 'object' ? address.port : port
          resolve({ server, redirectUri: `http://127.0.0.1:${actualPort}/auth/callback` })
        })
      }
      tryNext()
    })
  }

  private async finishOpenAi(flow: PendingFlow, server: Server, code: string) {
    try {
      const tokens = await exchangeOpenAiCode(this.endpoints, code, flow.verifier, flow.redirectUri)
      if (this.pending !== flow || flow.cancelled) return
      this.pending = null
      this.closeServer(flow)
      this.deps.onState(null, '')
      this.deps.onTokens(tokens)
    } catch (error) {
      this.failPending(flow, errorMessage(error, 'ChatGPT sign-in did not finish.'))
    }
  }
}
