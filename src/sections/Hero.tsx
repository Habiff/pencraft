import { Button } from '../components/Button'
import { DownloadIcon } from '../components/Icons'
import { LiveFixDemo } from '../components/LiveFixDemo'
import { ProductHuntBadge, ProductHuntOffer } from '../components/ProductHuntBadge'
import { StarButton } from '../components/StarButton'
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
            <span className="hero-kicker-item">Free &amp; open source</span>
            <span className="hero-kicker-item" aria-hidden>
              ·
            </span>
            <span className="hero-kicker-item">Windows &amp; macOS</span>
          </p>
          <h1>
            <span className="hl">Private</span>, local-first
            <br />
            <em>writing assistant.</em>
          </h1>
          <p className="hero-lead">
            Pencraft fixes spelling, grammar and clarity inside the apps you already type in. Built-in checks run on your device, so{' '}
            <strong>your writing stays local by default</strong>.
          </p>

          <div className="hero-ctas">
            <Button href={outboundUrl(site.windowsUrl)} size="lg">
              <DownloadIcon />
              Download for Windows
            </Button>
            <StarButton size="lg" variant="secondary" />
          </div>

          <p className="hero-alt">
            Also for macOS 13+:{' '}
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
            <li>Free core, no subscription</li>
          </ul>

          <div className="hero-launch">
            <ProductHuntBadge />
            <ProductHuntOffer />
          </div>
        </div>

        <div className="hero-visual">
          <LiveFixDemo />
        </div>
      </div>
    </section>
  )
}
