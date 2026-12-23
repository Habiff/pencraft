import { AlertTriangle, ChevronDown, Download, Info, Languages, Loader2, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import type { AppState, LanguagePackInfo, LanguagePackProgress } from '../../shared/types'

interface Props {
  state: AppState
  langs: LanguagePackInfo[]
  progress: Record<string, LanguagePackProgress>
  notify: (message: string, tone?: 'ok' | 'error') => void
  onLanguagesChanged: (languages: LanguagePackInfo[]) => void
}

function percentOf(progress: number | undefined): number {
  if (!progress || !Number.isFinite(progress)) return 0
  const value = progress <= 1 ? progress * 100 : progress
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function LanguagesTab({ state, langs, progress, notify, onLanguagesChanged }: Props) {
  const [query, setQuery] = useState('')
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set())

  const installed = langs.filter((lang) => lang.installed)
  const enabled = installed.filter((lang) => lang.enabled)
  const installedEnabled = enabled

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? langs.filter((lang) =>
          [lang.id, lang.name, lang.nativeName].some((value) => value.toLowerCase().includes(q)),
        )
      : [...langs]
    const rank = (lang: LanguagePackInfo) => {
      if (lang.id === 'en') return 0
      if (lang.id === 'en-GB') return 1
      if (lang.builtIn) return 2
      if (lang.installed) return 3
      return 4
    }
    return list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  }, [langs, query])

  function setBusy(id: string, on: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function handleDownload(lang: LanguagePackInfo) {
    if (busyIds.has(lang.id) || lang.downloading) return
    setBusy(lang.id, true)
    try {
      const res = await window.pencraft.downloadLanguage(lang.id)
      onLanguagesChanged(res.languages)
      if (!res.ok) {
        notify(res.error || `Could not download ${lang.name}.`, 'error')
      } else {
        notify(`${lang.name} is installed and turned on.`)
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : `Could not download ${lang.name}.`, 'error')
    } finally {
      setBusy(lang.id, false)
    }
  }

  async function handleToggle(lang: LanguagePackInfo) {
    try {
      const res = await window.pencraft.setLanguageEnabled(lang.id, !lang.enabled)
      onLanguagesChanged(res.languages)
      if (!res.ok) notify(res.error || 'Could not change this language.', 'error')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not change this language.', 'error')
    }
  }

  async function handleRemove(lang: LanguagePackInfo) {
    setBusy(lang.id, true)
    try {
      const res = await window.pencraft.removeLanguage(lang.id)
      onLanguagesChanged(res.languages)
      if (!res.ok) notify(res.error || `Could not remove ${lang.name}.`, 'error')
      else notify(`${lang.name} was removed. You can download it again at any time.`)
    } catch (error) {
      notify(error instanceof Error ? error.message : `Could not remove ${lang.name}.`, 'error')
    } finally {
      setBusy(lang.id, false)
    }
  }

  async function updateSetting(patch: Parameters<typeof window.pencraft.updateSettings>[0], errorMessage: string) {
    try {
      const res = await window.pencraft.updateSettings(patch)
      if (res.error) notify(res.error, 'error')
    } catch (error) {
      notify(error instanceof Error ? error.message : errorMessage, 'error')
    }
  }

  const autoDetect = state.settings.autoDetectLanguage
  const defaultOptions = installedEnabled.length > 0 ? installedEnabled : installed
  const defaultMissing = !defaultOptions.some((lang) => lang.id === state.settings.defaultLanguage)

  return (
    <div className="stack">
      <div className="stack" style={{ gap: 0 }}>
        <section className="card card-pad">
          <div className="setting-row" style={{ paddingTop: 0 }}>
            <div>
              <strong>Detect the language automatically</strong>
              <p>
                Pencraft reads your text and picks one of your enabled languages. Turn this off to always check in one default
                language.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoDetect}
              aria-label="Detect the language automatically"
              className={`switch${autoDetect ? ' on' : ''}`}
              onClick={() => void updateSetting({ autoDetectLanguage: !autoDetect }, 'Could not change language detection.')}
            />
          </div>
          {!autoDetect && (
            <div className="setting-row">
              <div>
                <strong>Default language</strong>
                <p>Live checking uses this language for the text you type, unless you pick another language in the test area on Home.</p>
              </div>
              <span className="select-wrap">
                <select
                  className="select"
                  value={defaultMissing ? (defaultOptions[0]?.id ?? 'en') : state.settings.defaultLanguage}
                  onChange={(event) =>
                    void updateSetting({ defaultLanguage: event.target.value }, 'Could not change the default language.')
                  }
                  aria-label="Default language"
                  style={{ maxWidth: 220 }}
                >
                  {defaultOptions.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden />
              </span>
            </div>
          )}
        </section>
      </div>

      <section className="card card-pad">
        <div className="lang-toolbar">
          <div className="search-wrap">
            <Search aria-hidden />
            <input
              className="input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${langs.length} languages…`}
              aria-label="Search languages"
            />
          </div>
          <div className="lang-summary">
            <span className="pill accent">{enabled.length} enabled</span>
            <span className="pill sky">{installed.length} installed</span>
            <span className="pill">{langs.length} packs</span>
          </div>
        </div>

        {!autoDetect && (
          <div className="notice info" style={{ marginBottom: 12 }}>
            <Info aria-hidden />
            <span>
              Auto-detect is off. Checks use{' '}
              <strong>{defaultOptions.find((lang) => lang.id === state.settings.defaultLanguage)?.name || 'English (US)'}</strong>.
            </span>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="test-empty" style={{ padding: '34px 10px' }}>
            <span className="ic">
              <Languages aria-hidden />
            </span>
            <strong>No language matches “{query}”</strong>
            <span>Try a language name, a native name, or a code like es or de.</span>
          </div>
        ) : (
          <div className="lang-grid">
            {filtered.map((lang) => {
              const prog = progress[lang.id]
              const downloading = lang.downloading || prog?.state === 'downloading' || busyIds.has(lang.id)
              const failed = prog?.state === 'error'
              const percent = downloading ? Math.max(percentOf(prog?.progress ?? lang.progress), lang.downloading ? 4 : 0) : 0
              const code = lang.id.includes('-') ? lang.id.split('-')[1].slice(0, 3) : lang.id.slice(0, 2)
              const englishBuiltIn = lang.builtIn && lang.sizeMB === 0
              const canToggle = lang.installed && !downloading
              return (
                <div
                  key={lang.id}
                  className={`lang-card${lang.enabled && lang.installed ? ' enabled' : ''}${downloading ? ' downloading' : ''}`}
                  title={`${lang.note}${lang.license ? ` · ${lang.license}` : ''}`}
                >
                  <span className="lang-code">{code.toUpperCase()}</span>
                  <div className="lang-info">
                    <div className="lang-title">
                      <strong>{lang.name}</strong>
                      <span className="lang-native">{lang.nativeName}</span>
                    </div>
                    <div className="lang-meta">
                      {englishBuiltIn ? (
                        <span className="lang-chip builtin">Built in</span>
                      ) : lang.bundled && lang.installed ? (
                        <span className="lang-chip installed">Bundled</span>
                      ) : lang.installed ? (
                        <span className="lang-chip installed">Installed</span>
                      ) : (
                        <span className="lang-chip">~{lang.sizeMB} MB</span>
                      )}
                      {failed ? (
                        <span className="lang-chip err" title={prog?.message}>
                          Download failed
                        </span>
                      ) : downloading ? (
                        <span>{percent}% · downloading</span>
                      ) : englishBuiltIn ? (
                        <span>{lang.id === 'en' ? 'US · grammar + spelling' : 'UK · grammar + spelling'}</span>
                      ) : lang.installed ? (
                        <span>{lang.enabled ? 'Spelling + grammar rules' : 'Turned off'}</span>
                      ) : (
                        <span>{lang.license}</span>
                      )}
                    </div>
                    {downloading && (
                      <div className="lang-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                        <i style={{ width: `${percent}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="lang-actions">
                    {!lang.installed && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleDownload(lang)}
                        disabled={downloading}
                        title={`Download ${lang.name} (~${lang.sizeMB} MB)`}
                      >
                        {downloading ? <Loader2 className="spin" /> : <Download />}
                        {downloading ? `${percent}%` : 'Download'}
                      </button>
                    )}
                    {lang.installed && !lang.builtIn && (
                      <button
                        type="button"
                        className="lang-remove"
                        onClick={() => void handleRemove(lang)}
                        disabled={downloading}
                        title={`Remove ${lang.name} from this PC`}
                        aria-label={`Remove ${lang.name}`}
                      >
                        <Trash2 />
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={lang.enabled && lang.installed}
                      aria-label={`${lang.enabled ? 'Turn off' : 'Turn on'} ${lang.name}`}
                      className={`switch${lang.enabled && lang.installed ? ' on' : ''}`}
                      onClick={() => void handleToggle(lang)}
                      disabled={!canToggle}
                      title={lang.installed ? (lang.enabled ? 'Turned on for checks' : 'Turn on for checks') : 'Download first'}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {Object.values(progress).some((item) => item.state === 'error') && (
          <div className="notice warn" style={{ marginTop: 12 }}>
            <AlertTriangle aria-hidden />
            <span>
              A download did not finish. Check your internet connection and press Download again on that language.
            </span>
          </div>
        )}

        <div className="lang-foot">
          Built-in checks always include English grammar with Harper, safe grammar rules for every language, and Hunspell spelling
          for each installed pack. Translations and deeper grammar for any language come from your AI. Language packs are
          downloaded on demand and stored only on this PC.
        </div>
      </section>
    </div>
  )
}
