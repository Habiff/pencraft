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
              Install on <em>Windows or Mac.</em>
            </>
          }
          lead="One download, a short first-run tour, then Pencraft waits in your tray or menu bar until you need it."
        />

        <div className="install-grid">
          <div className="download-card">
            <div className="download-top">
              <span className="download-file">{site.installerName}</span>
              <span className="download-chip">Windows 10 / 11 · 64-bit</span>
            </div>
            <p className="download-lead">
              Download version {site.version} for Windows from GitHub. macOS builds are on version {site.macVersion}, the
              latest release with macOS zips. The MIT-licensed core is free for everyone. No account needed, no bundled
              model.
            </p>

            <div className="download-actions">
              <Button href={outboundUrl(site.windowsUrl)} size="lg" className="w-full">
                <DownloadIcon />
                Download for Windows
              </Button>
              <div className="download-mac">
                <span className="download-mac-label">macOS 13 or newer · v{site.macVersion}</span>
                <div className="download-mac-buttons">
                  <Button href={outboundUrl(site.macArmUrl)} variant="secondary" size="md">
                    <DownloadIcon />
                    Apple Silicon
                  </Button>
                  <Button href={outboundUrl(site.macIntelUrl)} variant="secondary" size="md">
                    <DownloadIcon />
                    Intel Mac
                  </Button>
                </div>
              </div>
            </div>

            <div className="download-notes">
              <p>
                <ShieldIcon />
                <span>
                  Pencraft is new and not yet code-signed. If SmartScreen or Gatekeeper warns you, choose{' '}
                  <strong>More info → Run anyway</strong> on Windows, or right-click the app and choose{' '}
                  <strong>Open</strong> on macOS. The file is the same one published on GitHub Releases.
                </span>
              </p>
              <p>
                <ShieldIcon />
                <span>
                  Each release publishes SHA-256 files. Pinned checksums:{' '}
                  <a href={outboundUrl(site.windowsShaUrl)} target="_blank" rel="noreferrer">
                    Windows v{site.version} <ExternalIcon />
                  </a>
                  ,{' '}
                  <a href={outboundUrl(site.macArmShaUrl)} target="_blank" rel="noreferrer">
                    macOS arm64 v{site.macVersion} <ExternalIcon />
                  </a>
                  ,{' '}
                  <a href={outboundUrl(site.macIntelShaUrl)} target="_blank" rel="noreferrer">
                    macOS Intel v{site.macVersion} <ExternalIcon />
                  </a>
                  .{' '}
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
