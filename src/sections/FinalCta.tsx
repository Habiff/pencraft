import { Button } from '../components/Button'
import { DownloadIcon } from '../components/Icons'
import { LeafIcon } from '../components/Logo'
import { ProductHuntBadge } from '../components/ProductHuntBadge'
import { StarButton } from '../components/StarButton'
import { site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function FinalCta() {
  return (
    <section className="cta-band">
      <div className="container cta-inner">
        <div className="cta-copy">
          <p className="kicker kicker-lime">Pencraft {site.version} · Windows 10/11</p>
          <h2>
            Write your best, <em>everywhere you type.</em>
          </h2>
          <p className="cta-lead">
            The MIT-licensed core outside ee/ is free for personal and business use; Pencraft Teams is commercial and
            optional Pencraft Cloud credits are a separate paid service. Built-in checks work offline without an account.
          </p>
          <div className="cta-actions">
            <Button href={outboundUrl(site.windowsUrl)} variant="lime" size="lg">
              <DownloadIcon />
              Download for Windows
            </Button>
            <StarButton size="lg" variant="secondary" />
          </div>
          <p className="cta-alt">
            macOS build is not available in v{site.version}. See{' '}
            <a href={outboundUrl(site.releasesUrl)} target="_blank" rel="noreferrer">
              all releases
            </a>
            .
          </p>
          <ProductHuntBadge className="cta-ph" />
        </div>
        <div className="cta-art" aria-hidden>
          <span className="cta-leaf">
            <LeafIcon />
          </span>
          <span className="cta-word">Pencraft</span>
        </div>
      </div>
    </section>
  )
}
