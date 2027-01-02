// Built-in updater. It checks the public GitHub release feed, downloads the
// official Pencraft-Setup.exe into a temp folder, verifies its SHA-256 against
// the checksum asset published with the release, then starts the installer and
// quits. No third-party update service is involved.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs'
import { installerBytesMatch } from '../shared/installer-hash.mjs'
import { join } from 'node:path'
import type { UpdateState } from '../shared/types'

const REPO = 'Habiff/pencraft'
const API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`
const INSTALLER_NAME = 'Pencraft-Setup.exe'
const CHECKSUM_SUFFIX = '.sha256'
const MAX_INSTALLER_BYTES = 450 * 1024 * 1024
const CHECK_TIMEOUT_MS = 15_000
const DOWNLOAD_STALL_MS = 45_000

function abortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

/** Sleep that wakes up at once when the signal aborts. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export interface UpdateManagerDeps {
  currentVersion: string
  appIsPackaged: boolean
  platform: NodeJS.Platform
  /** Folder for the downloaded installer (usually app.getPath('temp')). */
  downloadDir: string
  onState: (state: UpdateState) => void
  /** Quit the app so the installer can replace files. */
  quit: () => void
}

interface ReleaseAsset {
  name?: unknown
  browser_download_url?: unknown
  size?: unknown
}

interface LatestRelease {
  tag_name?: unknown
  name?: unknown
  body?: unknown
  html_url?: unknown
  published_at?: unknown
  draft?: unknown
  prerelease?: unknown
  assets?: unknown
}

function parseVersion(raw: string): { parts: [number, number, number]; pre: string } | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(raw.trim())
  if (!match) return null
  return { parts: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] ?? '' }
}

/** True when `latest` is a newer release than `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i += 1) {
    if (a.parts[i] !== b.parts[i]) return a.parts[i] > b.parts[i]
  }
  // A release build (no suffix) is newer than a prerelease of the same version.
  if (a.pre === b.pre) return false
  if (!a.pre) return true
  if (!b.pre) return false
  return a.pre > b.pre
}

export function isGitHubDownload(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    return host === 'github.com' || host.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

function mb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10
}

function cleanNotes(raw: string): string {
  const text = raw.replace(/\r\n/g, '\n').trim()
  return text.length > 4000 ? `${text.slice(0, 3997)}...` : text
}

export class UpdateManager {
  private state: UpdateState
  private controller: AbortController | null = null
  private userCancelled = false
  private installerPath = ''
  private expectedInstallerSha256 = ''
  private assetUrl = ''
  private checksumUrl = ''
  private readonly canInstallHere: boolean

  constructor(private readonly deps: UpdateManagerDeps) {
    this.canInstallHere = deps.platform === 'win32' && deps.appIsPackaged
    this.state = {
      currentVersion: deps.currentVersion,
      canInstall: this.canInstallHere,
      status: 'idle',
      latestVersion: '',
      releaseName: '',
      notes: '',
      releaseUrl: `https://github.com/${REPO}/releases`,
      assetName: '',
      assetSize: 0,
      publishedAt: '',
      progress: null,
      downloadedMB: null,
      totalMB: null,
      message: '',
      error: '',
      checkedAt: null,
    }
  }

  getState(): UpdateState {
    return { ...this.state }
  }

  private set(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch }
    this.deps.onState(this.getState())
    return this.getState()
  }

  private busy(): boolean {
    return this.state.status === 'checking' || this.state.status === 'downloading' || this.state.status === 'installing'
  }

  /** Ask GitHub for the newest published release. */
  async check(options: { silent?: boolean } = {}): Promise<UpdateState> {
    if (this.busy()) return this.getState()
    const previous = this.state
    this.set({ status: 'checking', error: '', message: 'Checking GitHub Releases...', progress: null, downloadedMB: null, totalMB: null })
    const controller = new AbortController()
    this.controller = controller
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
    try {
      let response: Response
      try {
        response = await fetch(API_LATEST, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `Pencraft/${this.deps.currentVersion}`,
          },
          signal: controller.signal,
        })
      } catch {
        throw new Error('Could not reach GitHub. Check your internet connection and try again.')
      }
      if (response.status === 404) throw new Error('No published release was found on GitHub yet.')
      if (response.status === 403 || response.status === 429) {
        throw new Error('GitHub is limiting update checks right now. Try again in a few minutes, or open the release page.')
      }
      if (!response.ok) throw new Error(`GitHub replied ${response.status}. Try again later.`)
      const release = (await response.json().catch(() => null)) as LatestRelease | null
      if (!release || typeof release.tag_name !== 'string') throw new Error('GitHub sent an answer that could not be read.')
      if (release.draft === true || release.prerelease === true) throw new Error('The newest release is not published yet.')

      const latestVersion = release.tag_name.trim()
      const releaseUrl = typeof release.html_url === 'string' && release.html_url.startsWith('https://github.com/')
        ? release.html_url
        : `https://github.com/${REPO}/releases`
      const notes = typeof release.body === 'string' ? cleanNotes(release.body) : ''
      const releaseName = typeof release.name === 'string' ? release.name.trim() : latestVersion
      const publishedAt = typeof release.published_at === 'string' ? release.published_at : ''
      const checkedAt = Date.now()

      const assets: ReleaseAsset[] = Array.isArray(release.assets) ? (release.assets as ReleaseAsset[]) : []
      // Only Windows has an auto-installing asset. macOS and other systems get a link to the release page.
      const windowsBuild = this.deps.platform === 'win32'
      const installer = windowsBuild ? assets.find((asset) => asset.name === INSTALLER_NAME) : undefined
      const checksum = windowsBuild ? assets.find((asset) => asset.name === `${INSTALLER_NAME}${CHECKSUM_SUFFIX}`) : undefined
      const installerUrl = typeof installer?.browser_download_url === 'string' ? installer.browser_download_url : ''
      const checksumUrl = typeof checksum?.browser_download_url === 'string' ? checksum.browser_download_url : ''
      const assetSize = typeof installer?.size === 'number' && Number.isFinite(installer.size) ? installer.size : 0

      if (!isNewerVersion(latestVersion, this.deps.currentVersion)) {
        this.assetUrl = ''
        this.checksumUrl = ''
        return this.set({
          status: 'up-to-date',
          latestVersion,
          releaseName,
          notes,
          releaseUrl,
          publishedAt,
          checkedAt,
          assetName: '',
          assetSize: 0,
          canInstall: false,
          error: '',
          message: `You have the newest version (${this.deps.currentVersion}).`,
        })
      }

      if (!windowsBuild) {
        const platformName = this.deps.platform === 'darwin' ? 'macOS' : 'your system'
        this.assetUrl = ''
        this.checksumUrl = ''
        return this.set({
          status: 'available',
          latestVersion,
          releaseName,
          notes,
          releaseUrl,
          publishedAt,
          checkedAt,
          assetName: '',
          assetSize: 0,
          canInstall: false,
          error: '',
          message: `Version ${latestVersion} is out. Download the ${platformName} build from the release page and replace the app by hand.`,
        })
      }

      if (!isGitHubDownload(installerUrl)) {
        return this.set({
          status: 'available',
          latestVersion,
          releaseName,
          notes,
          releaseUrl,
          publishedAt,
          checkedAt,
          assetName: '',
          assetSize: 0,
          canInstall: false,
          error: '',
          message: `Version ${latestVersion} is out, but its installer is not attached to the release yet. Open the release page for details.`,
        })
      }

      this.assetUrl = installerUrl
      this.checksumUrl = isGitHubDownload(checksumUrl) ? checksumUrl : ''
      return this.set({
        status: 'available',
        latestVersion,
        releaseName,
        notes,
        releaseUrl,
        publishedAt,
        checkedAt,
        assetName: INSTALLER_NAME,
        assetSize,
        canInstall: false,
        error: '',
        message: `Version ${latestVersion} is ready to download.`,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The update check did not finish.'
      if (options.silent) {
        // Quiet background check: keep the old answer, only restore a clean idle state after an earlier failure.
        const wasError = previous.status === 'error'
        return this.set({
          ...previous,
          status: wasError ? 'idle' : previous.status,
          error: '',
          message: wasError ? '' : previous.message,
        })
      }
      return this.set({ status: 'error', error: message, message: '', canInstall: false })
    } finally {
      clearTimeout(timer)
      if (this.controller === controller) this.controller = null
    }
  }

  /** GitHub can list a release asset a moment before it is downloadable; retry transient errors twice. */
  private async fetchFile(url: string, signal: AbortSignal): Promise<Response> {
    const headers = { 'User-Agent': `Pencraft/${this.deps.currentVersion}` }
    for (let attempt = 0; ; attempt += 1) {
      let response: Response
      try {
        response = await fetch(url, { headers, signal, redirect: 'follow' })
      } catch (error) {
        if (signal.aborted || attempt >= 2) throw error
        await wait(700 * (attempt + 1), signal)
        continue
      }
      // Check the final URL after redirects: a download must start and end on GitHub.
      if (response.url && !isGitHubDownload(response.url)) {
        try { await response.body?.cancel() } catch { /* ignore */ }
        throw new Error('The update download came from an unexpected host, so it was stopped.')
      }
      const retryable = response.status === 404 || response.status === 429 || response.status >= 500
      if (!retryable || attempt >= 2) return response
      await wait(700 * (attempt + 1), signal)
    }
  }

  /** Download the installer and verify its published SHA-256. */
  async download(): Promise<UpdateState> {
    if (this.state.status === 'downloading' || this.state.status === 'installing' || this.state.status === 'checking') return this.getState()
    if (!this.assetUrl || !this.state.latestVersion) {
      return this.set({ status: 'error', error: 'Check for updates first, then try the download again.', message: '' })
    }
    if (!this.checksumUrl) {
      return this.set({
        status: 'error',
        error: 'This release has no checksum file, so the update was not downloaded. Open the release page to install it by hand.',
        message: '',
      })
    }

    const version = this.state.latestVersion
    let dir: string
    let file: string
    try {
      dir = join(this.deps.downloadDir, 'pencraft-update')
      mkdirSync(dir, { recursive: true })
      file = join(dir, `${INSTALLER_NAME.replace(/\.exe$/i, '')}-${version}.exe`)
      if (existsSync(file)) rmSync(file, { force: true })
      this.installerPath = ''
    } catch {
      return this.set({ status: 'error', error: 'Could not prepare the download folder.', message: '' })
    }

    const controller = new AbortController()
    this.controller = controller
    this.userCancelled = false
    this.set({ status: 'downloading', error: '', message: `Downloading version ${version}...`, progress: 0, downloadedMB: 0, totalMB: this.state.assetSize ? mb(this.state.assetSize) : null, canInstall: false })
    let fd: number | null = null
    let stall: NodeJS.Timeout | null = null
    const armStall = () => {
      if (stall) clearTimeout(stall)
      stall = setTimeout(() => controller.abort(), DOWNLOAD_STALL_MS)
    }
    try {
      armStall()
      const checksumResponse = await this.fetchFile(this.checksumUrl, controller.signal)
      if (!checksumResponse.ok) throw new Error('Could not read the update checksum. Try again later.')
      const checksumText = await checksumResponse.text()
      const expected = /^([a-f0-9]{64})\b/i.exec(checksumText.trim())?.[1]?.toLowerCase() ?? ''
      if (!expected) throw new Error('The update checksum file is not valid, so the update was stopped.')

      const response = await this.fetchFile(this.assetUrl, controller.signal)
      if (!response.ok || !response.body) throw new Error(`The download failed (GitHub replied ${response.status}). Try again later.`)
      armStall()
      const declared = Number(response.headers.get('content-length') ?? '0')
      const total = Number.isFinite(declared) && declared > 0 ? declared : this.state.assetSize
      if (total > MAX_INSTALLER_BYTES) throw new Error('The update file is larger than expected, so it was stopped.')

      const hash = createHash('sha256')
      const reader = response.body.getReader()
      fd = openSync(file, 'w')
      let received = 0
      let lastEmit = 0
      for (;;) {
        armStall()
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.byteLength === 0) continue
        received += value.byteLength
        if (received > MAX_INSTALLER_BYTES) {
          try { await reader.cancel() } catch { /* ignore */ }
          throw new Error('The update file is larger than expected, so it was stopped.')
        }
        writeSync(fd, value)
        hash.update(value)
        const now = Date.now()
        if (now - lastEmit > 140) {
          lastEmit = now
          const progress = total > 0 ? Math.min(0.99, received / total) : null
          this.set({
            progress,
            downloadedMB: mb(received),
            totalMB: total > 0 ? mb(total) : null,
            message: total > 0 ? `Downloading version ${version}... ${Math.round((received / total) * 100)}%` : `Downloading version ${version}...`,
          })
        }
      }
      closeSync(fd)
      fd = null
      if (received === 0) throw new Error('The download was empty. Try again later.')
      const actual = hash.digest('hex')
      if (actual !== expected) {
        try { rmSync(file, { force: true }) } catch { /* ignore */ }
        throw new Error('The update file did not match the release checksum, so it was deleted. Open the release page to install it by hand.')
      }
      if (statSync(file).size < 1024) throw new Error('The update file looks incomplete. Try again later.')
      this.installerPath = file
      this.expectedInstallerSha256 = expected
      return this.set({
        status: 'ready',
        progress: 1,
        downloadedMB: mb(received),
        canInstall: this.canInstallHere,
        message: this.canInstallHere
          ? `Version ${version} is downloaded and verified. Install it to close Pencraft and start the installer.`
          : `Version ${version} is downloaded and verified. Automatic install works only in the installed Windows app; open the release page to install it.`,
      })
    } catch (error) {
      if (stall) clearTimeout(stall)
      if (fd !== null) {
        try { closeSync(fd) } catch { /* ignore */ }
      }
      if (existsSync(file)) {
        try { rmSync(file, { force: true }) } catch { /* ignore */ }
      }
      const aborted = error instanceof Error && error.name === 'AbortError'
      if (aborted && this.userCancelled) {
        return this.set({
          status: 'available',
          error: '',
          progress: null,
          downloadedMB: null,
          totalMB: null,
          canInstall: false,
          message: `Download cancelled. Version ${version} is still ready to download.`,
        })
      }
      const message = aborted
        ? 'The download stopped responding. Check your internet connection and try again.'
        : error instanceof Error
          ? error.message
          : 'The download did not finish.'
      return this.set({ status: 'error', error: message, message: '', progress: null, downloadedMB: null, canInstall: false })
    } finally {
      if (stall) clearTimeout(stall)
      if (this.controller === controller) this.controller = null
    }
  }

  /** Stop a download that is in progress. The verified state resets to available. */
  cancel(): UpdateState {
    if (this.state.status !== 'downloading') return this.getState()
    this.userCancelled = true
    this.controller?.abort()
    return this.getState()
  }

  /** Start the verified installer and quit so it can replace the app files. */
  install(): UpdateState {
    if (this.state.status !== 'ready') {
      return this.set({ error: 'Download the update first.', message: '' })
    }
    if (!this.canInstallHere) {
      return this.set({ error: 'Automatic install works only in the installed Windows app. Open the release page to install the update by hand.' })
    }
    if (!this.installerPath || !existsSync(this.installerPath)) {
      this.installerPath = ''
      this.expectedInstallerSha256 = ''
      return this.set({ status: 'error', error: 'The downloaded update file is missing. Download it again.', message: '', canInstall: false })
    }
    let staged: Buffer
    try {
      staged = readFileSync(this.installerPath)
    } catch {
      this.installerPath = ''
      this.expectedInstallerSha256 = ''
      return this.set({ status: 'error', error: 'The downloaded update file is missing. Download it again.', message: '', canInstall: false })
    }
    const verified = installerBytesMatch(staged, this.expectedInstallerSha256)
    if (!verified.ok) {
      this.installerPath = ''
      this.expectedInstallerSha256 = ''
      return this.set({
        status: 'error',
        error: 'The downloaded update file changed or is missing. It was not installed. Download it again.',
        message: '',
        canInstall: false,
      })
    }
    let failed = false
    try {
      const child = spawn(this.installerPath, [], { detached: true, stdio: 'ignore', windowsHide: false })
      child.once('error', () => {
        failed = true
        this.installerPath = ''
        this.set({
          status: 'error',
          error: 'Could not start the installer. Open the release page to install it by hand.',
          message: '',
          canInstall: false,
        })
      })
      child.unref()
    } catch {
      return this.set({ status: 'error', error: 'Could not start the installer. Open the release page to install it by hand.', message: '', canInstall: false })
    }
    this.set({ status: 'installing', error: '', message: `Starting the installer for version ${this.state.latestVersion}...` })
    setTimeout(() => {
      if (!failed) this.deps.quit()
    }, 900)
    return this.getState()
  }

  /** Stop any running request. Called when the app quits. */
  dispose(): void {
    this.controller?.abort()
    this.controller = null
  }
}
