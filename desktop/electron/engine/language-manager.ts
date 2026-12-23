// Installs, removes and loads offline language packs (Hunspell dictionaries).

import { existsSync, mkdirSync, statSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { LanguagePackInfo, LanguagePackProgress } from '../../shared/types'
import { BUNDLED_PACK_IDS, CATALOG_BY_ID, LANGUAGE_CATALOG, type CatalogEntry } from './catalog'
import { createSpellChecker, type SpellChecker } from './spelling'

interface PackLocation {
  dir: string
  aff: string
  dic: string
  builtIn: boolean
}

export class LanguageManager {
  private readonly bundledRoot: string
  private readonly userRoot: string
  private readonly builtIn = new Set<string>()
  private readonly userInstalled = new Set<string>()
  private readonly downloading = new Map<string, number>()
  private readonly spellCache = new Map<string, Promise<SpellChecker>>()

  constructor(resourcesDir: string, userDataDir: string) {
    this.bundledRoot = join(resourcesDir, 'language-packs')
    this.userRoot = join(userDataDir, 'languages')
    mkdirSync(this.userRoot, { recursive: true })
    this.scan()
  }

  private scan() {
    for (const entry of LANGUAGE_CATALOG) {
      if (entry.builtIn) {
        this.builtIn.add(entry.id)
        continue
      }
      if (this.hasFiles(this.bundledRoot, entry)) this.builtIn.add(entry.id)
      if (this.hasFiles(this.userRoot, entry)) this.userInstalled.add(entry.id)
    }
  }

  private hasFiles(root: string, entry: CatalogEntry): boolean {
    if (!entry.files) return false
    const dir = join(root, entry.id)
    try {
      const aff = join(dir, entry.files.affName)
      const dic = join(dir, entry.files.dicName)
      return existsSync(aff) && existsSync(dic) && statSync(aff).size > 20 && statSync(dic).size > 20
    } catch {
      return false
    }
  }

  private locate(id: string): PackLocation | null {
    const entry = CATALOG_BY_ID.get(id)
    if (!entry || !entry.files) return null
    if (entry.builtIn) return null
    for (const [root, builtIn] of [
      [this.bundledRoot, true],
      [this.userRoot, false],
    ] as const) {
      if (this.hasFiles(root, entry)) {
        const dir = join(root, id)
        return { dir, aff: join(dir, entry.files.affName), dic: join(dir, entry.files.dicName), builtIn }
      }
    }
    return null
  }

  getInstalledIds(): string[] {
    return LANGUAGE_CATALOG.filter((entry) => this.isInstalled(entry.id)).map((entry) => entry.id)
  }

  isInstalled(id: string): boolean {
    const entry = CATALOG_BY_ID.get(id)
    if (!entry) return false
    if (entry.builtIn) return true
    return this.builtIn.has(id) || this.userInstalled.has(id)
  }

  list(enabledIds: string[]): LanguagePackInfo[] {
    const enabled = new Set(enabledIds)
    return LANGUAGE_CATALOG.map((entry) => {
      const installed = this.isInstalled(entry.id)
      return {
        id: entry.id,
        name: entry.name,
        nativeName: entry.nativeName,
        bundled: BUNDLED_PACK_IDS.includes(entry.id),
        builtIn: entry.builtIn || this.builtIn.has(entry.id),
        installed,
        enabled: enabled.has(entry.id),
        downloadable: Boolean(entry.files) && !installed,
        downloading: this.downloading.has(entry.id),
        progress: this.downloading.get(entry.id) ?? 0,
        sizeMB: entry.sizeMB,
        license: entry.license,
        sourceUrl: entry.sourceUrl,
        note: entry.note,
      }
    })
  }

  async download(id: string, onProgress: (update: LanguagePackProgress) => void): Promise<void> {
    const entry = CATALOG_BY_ID.get(id)
    if (!entry || !entry.files) throw new Error('This language has no downloadable dictionary.')
    if (this.isInstalled(id)) {
      onProgress({ id, progress: 100, state: 'done' })
      return
    }
    if (this.downloading.has(id)) throw new Error('This language pack is already downloading.')
    this.downloading.set(id, 0)
    onProgress({ id, progress: 0, state: 'downloading' })

    const tmp = join(this.userRoot, `.tmp-${id}-${Date.now()}`)
    const target = join(this.userRoot, id)
    try {
      await mkdir(tmp, { recursive: true })
      const files: Array<{ url: string; name: string; from: number; to: number }> = [
        { url: entry.files.aff, name: entry.files.affName, from: 0, to: 45 },
        { url: entry.files.dic, name: entry.files.dicName, from: 45, to: 100 },
      ]
      for (const file of files) {
        const response = await fetch(file.url, { signal: AbortSignal.timeout(90_000), redirect: 'follow' })
        if (!response.ok) throw new Error(`Download failed (${response.status}). Check your connection and try again.`)
        const total = Number(response.headers.get('content-length')) || 0
        const buffer = Buffer.from(await response.arrayBuffer())
        if (buffer.length < 20) throw new Error('The downloaded dictionary was empty or damaged.')
        await writeFile(join(tmp, file.name), buffer)
        const share = total > 0 ? Math.min(1, buffer.length / total) : 1
        const progress = Math.round(file.from + (file.to - file.from) * share)
        this.downloading.set(id, progress)
        onProgress({ id, progress, state: 'downloading' })
      }
      // Validate the dictionary before making it visible to the checker.
      const aff = await readFile(join(tmp, entry.files.affName))
      const dic = await readFile(join(tmp, entry.files.dicName))
      const check = await createSpellChecker(aff, dic)
      check.close()
      await rm(target, { recursive: true, force: true })
      await rename(tmp, target)
      this.userInstalled.add(id)
      this.downloading.delete(id)
      onProgress({ id, progress: 100, state: 'done' })
    } catch (error) {
      this.downloading.delete(id)
      await rm(tmp, { recursive: true, force: true }).catch(() => undefined)
      const message = error instanceof Error ? error.message : 'Download failed.'
      onProgress({ id, progress: 0, state: 'error', message })
      throw error
    }
  }

  async remove(id: string): Promise<void> {
    const entry = CATALOG_BY_ID.get(id)
    if (!entry) throw new Error('Unknown language pack.')
    if (entry.builtIn || this.builtIn.has(id)) throw new Error('This language is built into Pencraft and cannot be removed.')
    const cached = this.spellCache.get(id)
    this.spellCache.delete(id)
    if (cached) await cached.then((checker) => checker.close()).catch(() => undefined)
    const dir = join(this.userRoot, id)
    await rm(dir, { recursive: true, force: true })
    this.userInstalled.delete(id)
  }

  async getSpellChecker(id: string): Promise<SpellChecker> {
    const cached = this.spellCache.get(id)
    if (cached) return cached
    const entry = CATALOG_BY_ID.get(id)
    const location = this.locate(id)
    if (!entry || !entry.files || !location) throw new Error('The language pack is not installed.')
    const promise = (async () => {
      const aff = await readFile(location.aff)
      const dic = await readFile(location.dic)
      return createSpellChecker(aff, dic)
    })()
    this.spellCache.set(id, promise)
    promise.catch(() => this.spellCache.delete(id))
    // Keep only a few dictionaries in WASM memory at once.
    if (this.spellCache.size > 4) {
      for (const key of [...this.spellCache.keys()]) {
        if (key === id) continue
        const old = this.spellCache.get(key)
        this.spellCache.delete(key)
        if (old) void old.then((checker) => checker.close()).catch(() => undefined)
        if (this.spellCache.size <= 4) break
      }
    }
    return promise
  }
}
