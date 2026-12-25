import { Button } from '../components/Button'
import { DownloadIcon, ExternalIcon, ShieldIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { installSteps, site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function Install() {
  return (
    <section id="install" className="section section-install">
      <div className="container">
        <SectionHead
          kicker="Install"
          title={
            <>
              Ready in <em>a minute.</em>
            </>
          }
          lead="A small Windows download, a short first-run tour, and Pencraft waits in your tray until you need it."
        />

        <div className="install-grid">
          <div className="download-card">
            <div className="download-top">
              <span className="download-file">{site.installerName}</span>
              <span className="download-chip">Windows 10 / 11 · 64-bit</span>
            </div>
            <p className="download-lead">
              Download version {site.version} from GitHub. The MIT-licensed core outside ee/ is free for everyone;
              Pencraft Teams is commercial and Pencraft Cloud credits are a separate paid hosted service. No account is
              needed for local checks; no model is bundled.
            </p>

            <div className="download-actions">
              <Button href={outboundUrl(site.windowsUrl)} size="lg" className="w-full">
                <DownloadIcon />
                Download for Windows
              </Button>
              <div className="download-mac">
                <span className="download-mac-label">macOS 13+ · unavailable in v{site.version}</span>
                <p>
                  The latest release has no macOS ZIP assets and no tested macOS download exists. The source includes
                  macOS code; see{' '}
                  <a href={outboundUrl(site.releasesUrl)} target="_blank" rel="noreferrer">
                    all releases
                  </a>{' '}
                  for status.
                </p>
              </div>
            </div>

            <div className="download-notes">
              <p>
                <ShieldIcon />
                <span>
                  Pencraft is new and not yet code-signed. If SmartScreen warns you, choose{' '}
                  <strong>More info → Run anyway</strong>. The file is the same one published on GitHub Releases.
                </span>
              </p>
              <p>
                <ShieldIcon />
                <span>
                  The v{site.version} release publishes SHA-256 files for the Windows installer and both extension zips.
                  The latest release has no macOS ZIP assets.{' '}
                  <a href={outboundUrl(site.releasesUrl)} target="_blank" rel="noreferrer">
                    All releases &amp; checksums <ExternalIcon />
                  </a>
                </span>
              </p>
            </div>
          </div>

          <ol className="install-steps">
            {installSteps.map((step, index) => (
              <li key={step.title}>
                <span className="install-num" aria-hidden>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {step.hint ? <p className="install-hint">{step.hint}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
