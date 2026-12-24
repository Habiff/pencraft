import { AlertTriangle, BookOpen, CheckCircle2, ExternalLink, Languages, LayoutDashboard, Loader2, Settings2, Sparkles, X } from 'lucide-react'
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

const isMacPlatform = /Mac/i.test(navigator.platform || navigator.userAgent)
import { WriteTab } from './WriteTab'
import type { TabKey } from './ui'

type Tone = 'ok' | 'error'

interface Toast {
  id: number
  message: string
  tone: Tone
}

const TAB_COPY: Record<Exclude<TabKey, 'home'>, { title: string; description: string }> = {
  write: {
    title: 'Write',
    description: 'A focused editor with live checking, AI writing tools, tone and readability. Your draft stays on this PC.',
  },
  languages: {
    title: 'Languages',
    description: 'Pencraft detects the language for you. English is built in. Other languages download only when you need them.',
  },
  ai: {
    title: 'AI',
    description: 'Sign in to an AI account, use Light AI on this PC, or turn AI off. Built-in checks always work.',
  },
  settings: {
    title: 'Settings',
    description: 'Live checking, your dictionary, the browser extension, updates and shortcuts.',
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
      if (alive && (next === 'home' || next === 'write' || next === 'languages' || next === 'ai' || next === 'settings')) setTab(next)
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

  const installedCount = useMemo(() => langs.filter((lang) => lang.installed && lang.enabled).length, [langs])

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

  const navItems: Array<{ key: TabKey; label: string; icon: ReactNode }> = [
    { key: 'home', label: 'Home', icon: <LayoutDashboard aria-hidden /> },
    { key: 'write', label: 'Write', icon: <BookOpen aria-hidden /> },
    { key: 'languages', label: 'Languages', icon: <Languages aria-hidden /> },
    { key: 'ai', label: 'AI', icon: <Sparkles aria-hidden /> },
    { key: 'settings', label: 'Settings', icon: <Settings2 aria-hidden /> },
  ]

  const copy = tab === 'home' ? null : TAB_COPY[tab]
  const liveOn = state.settings.liveCheckingEnabled && state.live.available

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
    <div className={`app ${isMacPlatform ? 'platform-mac' : 'platform-win'}`}>
      <div className="titlebar" aria-hidden />
      <aside className="sidebar">
        <div className="sidebar-drag" aria-hidden />
        <div className="brand">
          <LogoMark />
          <div className="brand-name">Pencraft</div>
        </div>

        <nav className="nav" aria-label="Main navigation">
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
              {item.key === 'languages' && installedCount > 0 && <span className="nav-badge">{installedCount}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <button type="button" className="side-status" onClick={() => setTab('settings')}>
          <span className={liveOn ? 'dot pulse' : 'dot grey'} />
          <span>{liveOn ? 'Live checking on' : state.settings.liveCheckingEnabled ? 'Live checking needs setup' : 'Live checking off'}</span>
        </button>

        <div className="side-foot">
          <span>v{state.version}</span>
          <button type="button" onClick={() => void window.pencraft.openExternal('https://github.com/Habiff/pencraft')}>
            GitHub <ExternalLink aria-hidden />
          </button>
        </div>
      </aside>

      <main className="main" ref={mainRef}>
        <div className="main-inner" key={tab}>
          {copy && (
            <header className="page-head">
              <div>
                <h1>{copy.title}</h1>
                <p>{copy.description}</p>
              </div>
              <div className="head-actions">
                {tab === 'languages' && installedCount > 0 && <span className="pill accent">{installedCount} on</span>}
                {tab === 'ai' && (
                  <span className={`pill ${state.settings.engineMode === 'offline' ? '' : 'accent'}`}>{state.activeEngineLabel}</span>
                )}
              </div>
            </header>
          )}

          {tab === 'home' && <HomeTab state={state} langs={langs} onNavigate={setTab} notify={notify} />}
          {tab === 'write' && <WriteTab state={state} notify={notify} onNavigate={setTab} />}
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
