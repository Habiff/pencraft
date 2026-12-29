import { Button } from '../components/Button'
import { DownloadIcon } from '../components/Icons'
import { LiveFixDemo } from '../components/LiveFixDemo'
import { site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function Hero() {
  return (
    <section id="top" className="hero">
      <div className="hero-bg" aria-hidden />
      <div className="container hero-grid">
        <div className="hero-copy">
          <p className="kicker hero-kicker">
            <span className="kicker-dot" aria-hidden />
            <span className="hero-kicker-item">Open-source Grammarly alternative</span>
            <span className="hero-kicker-item" aria-hidden>
              ·
            </span>
            <span className="hero-kicker-item">Free core</span>
          </p>
          <h1>
            Catch <span className="hl">typos.</span>
            <br />
            <em>Keep your voice.</em>
          </h1>
          <p className="hero-lead">
            Pencraft checks spelling and grammar as you type on Windows and Mac. <strong>Built-in checks work offline.</strong> You decide which edits to keep.
          </p>

          <div className="hero-ctas">
            <Button href={outboundUrl(site.windowsUrl)} size="lg">
              <DownloadIcon />
              Download for Windows
            </Button>
            <a className="watch-link" href="#videos">Watch a demo ↓</a>
          </div>

          <p className="hero-alt">
            Also for macOS 13+ (v{site.macVersion}):{' '}
            <a href={outboundUrl(site.macArmUrl)} target="_blank" rel="noreferrer">
              Apple Silicon
            </a>{' '}
            ·{' '}
            <a href={outboundUrl(site.macIntelUrl)} target="_blank" rel="noreferrer">
              Intel
            </a>{' '}
            ·{' '}
            <a href={outboundUrl(site.releasesUrl)} target="_blank" rel="noreferrer">
              All releases
            </a>
          </p>

          <ul className="hero-trust">
            <li>No account needed</li>
            <li>No telemetry</li>
            <li>Works offline</li>
            <li>Optional AI</li>
            <li>Free core, no subscription</li>
          </ul>


        </div>

        <div className="hero-visual">
          <LiveFixDemo />
        </div>
      </div>
    </section>
  )
}
