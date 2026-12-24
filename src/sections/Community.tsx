import { Button } from '../components/Button'
import { GithubIcon } from '../components/GithubIcon'
import { ArrowRightIcon, CheckIcon, ExternalIcon } from '../components/Icons'
import { LogoMark } from '../components/Logo'
import { SectionHead } from '../components/SectionHead'
import { StarButton } from '../components/StarButton'
import { site } from '../content'
import { outboundUrl } from '../lib/campaign'

const licensePoints = [
  'Free to use, copy, modify and share, including for business use.',
  'Fork it, audit it, or build the installer yourself from source.',
  'Third-party components, fonts and the bundled Hunspell dictionaries keep their own licenses.',
]

const repoLinks = [
  { label: 'Issues & ideas', href: site.issuesUrl },
  { label: 'Contributing guide', href: site.contributingUrl },
  { label: 'Releases & checksums', href: site.releasesUrl },
  { label: 'Security policy', href: site.securityUrl },
  { label: 'Scope matrix (190 items)', href: site.scopeMatrixUrl },
  { label: 'Third-party notices', href: site.noticesUrl },
]

export function Community() {
  return (
    <section id="community" className="section section-community">
      <div className="container">
        <SectionHead
          index="07"
          kicker="Open source & community"
          title={
            <>
              What’s <em>free?</em>
            </>
          }
          lead="Read the code, build Pencraft yourself or contribute a fix."
        />

        <div className="compare-wrap offer-wrap">
          <table className="compare-table">
            <caption className="sr-only">Free core, Cloud and Teams</caption>
            <thead>
              <tr>
                <th scope="col">Offering</th>
                <th scope="col">What it includes</th>
                <th scope="col">Availability</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Free core</th>
                <td data-label="What it includes">Desktop app, browser extension and local writing checks</td>
                <td data-label="Availability">Available under MIT</td>
              </tr>
              <tr>
                <th scope="row">Pencraft Cloud</th>
                <td data-label="What it includes">Optional hosted AI credits</td>
                <td data-label="Availability">Paid credits in Cloud-enabled builds</td>
              </tr>
              <tr>
                <th scope="row">Pencraft Teams</th>
                <td data-label="What it includes">Company features under a commercial license</td>
                <td data-label="Availability">Separate commercial license</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="community-grid">
          <div className="license-panel">
            <div className="license-head">
              <span className="license-badge">MIT License</span>
              <span className="license-flag">Pencraft core</span>
            </div>
            <ul className="license-list">
              {licensePoints.map((point) => (
                <li key={point}>
                  <CheckIcon />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="license-actions">
              <Button href={outboundUrl(site.licenseUrl)} variant="primary" size="md">
                Read the license
                <ExternalIcon />
              </Button>
              <Button href={outboundUrl(site.licensingUrl)} variant="ghost" size="md">
                Licensing details
                <ArrowRightIcon />
              </Button>
            </div>
          </div>

          <div className="repo-card">
            <div className="repo-head">
              <span className="repo-avatar" aria-hidden>
                <LogoMark />
              </span>
              <div>
                <span className="repo-name">{site.repoSlug}</span>
                <span className="repo-meta">Public repository · v{site.version}</span>
              </div>
              <span className="repo-license">MIT</span>
            </div>
            <p className="repo-lead">
              Open an issue with a bug or an idea. Pull requests are welcome: small, focused changes with a clear note
              on how you tested them are easiest to merge.
            </p>
            <div className="repo-actions">
              <StarButton size="md" variant="primary" />
              <Button href={outboundUrl(site.githubUrl)} variant="secondary" size="md">
                <GithubIcon />
                Browse the source
              </Button>
            </div>
            <div className="repo-links">
              {repoLinks.map((link) => (
                <a key={link.href} href={outboundUrl(link.href)} target="_blank" rel="noreferrer">
                  {link.label}
                  <ExternalIcon />
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="family-strip">
          <span className="family-icon" aria-hidden>
            <LogoMark />
          </span>
          <p>
            <strong>Pencraft is a product of habiff.si.</strong> We build small, local-first tools: Pencraft for writing, and{' '}
            <a href={site.rumeUrl} target="_blank" rel="noreferrer">
              Rume <ExternalIcon />
            </a>{' '}
            for local chat with coding agents. More at{' '}
            <a href={site.orgUrl} target="_blank" rel="noreferrer">
              habiff.si <ExternalIcon />
            </a>
            .
          </p>
        </div>
      </div>
    </section>
  )
}
