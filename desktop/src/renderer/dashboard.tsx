import { AlertTriangle, CheckCircle2, ExternalLink, Languages, LayoutDashboard, Loader2, Settings2, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import type { AppState, LanguagePackInfo, LanguagePackProgress } from '../../shared/types'
import { AiTab } from './AiTab'
import './base.css'
import './dashboard.css'
import { HomeTab } from './HomeTab'
import { LanguagesTab } from './LanguagesTab'
import { SettingsTab } from './SettingsTab'
import { Tour } from './Tour'
import { LogoMark } from './ui'
import type { TabKey } from './ui'

type Tone = 'ok' | 'error'

interface Toast {
  id: number
  message: string
  tone: Tone
}

const TAB_COPY: Record<Exclude<TabKey, 'home'>, { eyebrow: string; title: ReactNode; description: string }> = {
  languages: {
    eyebrow: 'Languages',
    title: (
      <>
        Type in <em>any language.</em>
      </>
    ),
    description: 'Pencraft detects the language for you. English grammar is built in. More languages download when you need them, and every check stays on this PC.',
  },
  ai: {
    eyebrow: 'AI model',
    title: (
      <>
        Use the AI <em>you already have.</em>
      </>
    ),
    description: 'Pencraft looks for AI on this PC — local models, API keys and installed apps. Or download the small Light AI, or turn AI off. Built-in spelling and grammar always work.',
  },
  settings: {
    eyebrow: 'Settings',
    title: (
      <>
        Keep it <em>simple.</em>
      </>
    ),
    description: 'Live checking, the browser extension, your personal dictionary and the optional shortcut.',
  },
}

function DashboardApp() {
  const [state, setState] = useState<AppState | null>(null)
  const [langs, setLangs] = useState<LanguagePackInfo[]>([])
  const [progress, setProgress] = useState<Record<string, LanguagePackProgress>>({})
  const [tab, setTab] = useState<TabKey>('home')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [loadError, setLoadError] = useState('')
  const [tourOpen, setTourOpen] = useState(false)
  const tourChecked = useRef(false)
  const toastId = useRef(0)
  const mainRef = useRef<HTMLDivElement>(null)

  const notify = useCallback((message: string, tone: Tone = 'ok') => {
    const id = ++toastId.current
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id))
    }, 3800)
  }, [])

  useEffect(() => {
    let alive = true
    const offState = window.pencraft.onState((next) => {
      if (alive) setState(next)
    })
    const offLight = window.pencraft.onLightStatus((status) => {
      if (alive) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                light: status,
                activeEngineLabel: prev.settings.engineMode === 'light' && status.available ? 'Light AI' : prev.activeEngineLabel,
              }
            : prev,
        )
      }
    })
    const offLanguages = window.pencraft.onLanguagesChanged((list) => {
      if (alive) setLangs(list)
    })
    const offProgress = window.pencraft.onLanguageProgress((update) => {
      if (alive) setProgress((prev) => ({ ...prev, [update.id]: update }))
    })
    const offNavigate = window.pencraft.onNavigate((next) => {
      if (alive && (next === 'home' || next === 'languages' || next === 'ai' || next === 'settings')) setTab(next)
    })
    Promise.all([window.pencraft.getState(), window.pencraft.listLanguages()])
      .then(([initialState, languages]) => {
        if (!alive) return
        setState(initialState)
        setLangs(languages)
      })
      .catch((error) => {
        if (alive) setLoadError(error instanceof Error ? error.message : 'Could not load Pencraft.')
      })
    return () => {
      alive = false
      offState()
      offLight()
      offLanguages()
      offProgress()
      offNavigate()
    }
  }, [])

  useEffect(() => {
    if (!state || tourChecked.current) return
    tourChecked.current = true
    if (!state.settings.tourCompleted) setTourOpen(true)
  }, [state])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'auto' })
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [tab])

  const counts = useMemo(() => {
    const installed = langs.filter((lang) => lang.installed)
    return {
      enabled: installed.filter((lang) => lang.enabled).length,
      installed: installed.length,
      total: langs.length,
    }
  }, [langs])

  if (loadError) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 30 }}>
        <div className="card card-pad" style={{ maxWidth: 420, textAlign: 'center' }}>
          <AlertTriangle style={{ width: 26, height: 26, color: 'var(--amber)', marginBottom: 8 }} />
          <h2 style={{ margin: '0 0 6px', fontSize: 19 }}>Pencraft could not start its window</h2>
          <p className="muted" style={{ margin: '0 0 14px', fontSize: 13 }}>
            {loadError}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <LogoMark />
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--muted)', fontSize: 12.5 }}>
            <Loader2 className="spin" style={{ width: 14, height: 14, color: 'var(--accent)' }} />
            Loading Pencraft…
          </div>
        </div>
      </div>
    )
  }

  const navItems: Array<{ key: TabKey; label: string; icon: ReactNode; badge?: string }> = [
    { key: 'home', label: 'Home', icon: <LayoutDashboard aria-hidden /> },
    { key: 'languages', label: 'Languages', icon: <Languages aria-hidden />, badge: counts.installed ? String(counts.installed) : undefined },
    { key: 'ai', label: 'AI model', icon: <Sparkles aria-hidden /> },
    { key: 'settings', label: 'Settings', icon: <Settings2 aria-hidden /> },
  ]

  const shortcutParts = state.shortcutLabel.split(' + ')
  const copy = tab === 'home' ? null : TAB_COPY[tab]
  const liveOn = state.settings.liveCheckingEnabled && state.live.available
  const engineDot =
    state.settings.engineMode === 'offline'
      ? 'dot grey'
      : state.settings.engineMode === 'light'
        ? state.light.state === 'ready'
          ? 'dot pulse'
          : state.light.state === 'starting' || state.light.state === 'downloading'
            ? 'dot amber'
            : state.light.state === 'error'
              ? 'dot red'
              : 'dot grey'
        : 'dot pulse'

  async function finishTour() {
    setTourOpen(false)
    try {
      const res = await window.pencraft.updateSettings({ tourCompleted: true })
      setState(res.state)
    } catch {
      // The tour can open again next time; nothing else depends on it.
    }
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <LogoMark />
          <div>
            <div className="brand-name">Pencraft</div>
            <div className="brand-sub">Writing assistant</div>
          </div>
        </div>

        <nav className="nav" aria-label="Main navigation">
          <div className="nav-label">Workspace</div>
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item${tab === item.key ? ' active' : ''}`}
              aria-current={tab === item.key ? 'page' : undefined}
              onClick={() => setTab(item.key)}
            >
              {item.icon}
              {item.label}
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="side-card">
          <div className="side-card-top">
            <span className={liveOn ? 'dot pulse' : 'dot grey'} />
            <span>{liveOn ? 'Live checking on' : 'Live checking off'}</span>
          </div>
          <div className="side-card-sub">
            {state.live.extensionCovered
              ? 'The browser extension is handling this tab.'
              : liveOn
                ? 'Type in any app. Underlines and fixes appear as you write.'
                : 'Turn it on in Settings, or use the optional shortcut.'}
          </div>
          <div className="side-keys" aria-label={`Fallback shortcut ${state.shortcutLabel}`}>
            {shortcutParts.map((part, index) => (
              <span key={`${part}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {index > 0 && <span style={{ color: 'var(--faint)', fontSize: 10 }}>+</span>}
                <kbd className="key sm">{part}</kbd>
              </span>
            ))}
          </div>
          <div className="side-card-sub">Optional shortcut for selected text</div>
          <button type="button" className="side-card-btn" onClick={() => setTab('settings')}>
            Live settings <span aria-hidden>→</span>
          </button>
        </div>

        <div className="side-foot">
          <span>v{state.version}</span>
          <button type="button" onClick={() => void window.pencraft.openExternal('https://github.com/vyva360-byte/pencraft')}>
            GitHub <ExternalLink aria-hidden />
          </button>
        </div>
      </aside>

      <main className="main" ref={mainRef}>
        <div className="main-inner" key={tab}>
          {copy && (
            <header className="page-head">
              <div>
                <span className="eyebrow">
                  <Sparkles aria-hidden /> {copy.eyebrow}
                </span>
                <h1>{copy.title}</h1>
                <p>
                  {tab === 'languages' ? `${copy.description} ${counts.total || 45} packs, ${counts.enabled} turned on.` : copy.description}
                </p>
              </div>
              <div className="head-actions">
                {tab === 'languages' && (
                  <span className="pill accent">
                    <span className="dot pulse" /> On this PC
                  </span>
                )}
                {tab === 'ai' && (
                  <span className={`pill ${state.settings.engineMode === 'offline' ? '' : 'accent'}`}>
                    <span className={engineDot} /> {state.activeEngineLabel}
                  </span>
                )}
              </div>
            </header>
          )}

          {tab === 'home' && (
            <HomeTab
              state={state}
              langs={langs}
              onNavigate={setTab}
              onOpenTour={() => setTourOpen(true)}
              notify={notify}
            />
          )}
          {tab === 'languages' && (
            <LanguagesTab state={state} langs={langs} progress={progress} notify={notify} onLanguagesChanged={setLangs} />
          )}
          {tab === 'ai' && <AiTab state={state} notify={notify} onState={setState} />}
          {tab === 'settings' && <SettingsTab state={state} notify={notify} onState={setState} onOpenTour={() => setTourOpen(true)} />}
        </div>
      </main>

      <div className="toast-wrap" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast${toast.tone === 'error' ? ' error' : ''}`} role="status">
            {toast.tone === 'error' ? <AlertTriangle aria-hidden /> : <CheckCircle2 aria-hidden />}
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
              aria-label="Dismiss"
              style={{ border: 0, background: 'transparent', color: 'inherit', opacity: 0.6, padding: 2, display: 'grid', placeItems: 'center' }}
            >
              <X style={{ width: 12, height: 12 }} />
            </button>
          </div>
        ))}
      </div>

      {tourOpen && <Tour onClose={() => void finishTour()} />}
    </div>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<DashboardApp />)
