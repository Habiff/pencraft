import { Button } from '../components/Button'
import { GithubIcon } from '../components/GithubIcon'
import { ArrowRightIcon, CheckIcon, ExternalIcon } from '../components/Icons'
import { LogoMark } from '../components/Logo'
import { SectionHead } from '../components/SectionHead'
import { StarButton } from '../components/StarButton'
import { site } from '../content'
import { outboundUrl } from '../lib/campaign'

const licensePoints = [
  'Free to use, copy, modify and share for personal, educational and other noncommercial purposes.',
  'Business or commercial use needs a commercial license — a written agreement is needed before commercial use starts.',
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
          kicker="Source-available & community"
          title={
            <>
              Public source. <em>Free for people.</em>
            </>
          }
          lead="Pencraft is free and source-available, not a subscription. Read the code, check the claims, or help make it better."
        />

        <div className="community-grid">
          <div className="license-panel">
            <div className="license-head">
              <span className="license-badge">PolyForm Noncommercial 1.0.0</span>
              <span className="license-flag">Source-available · not OSI open source</span>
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
              <Button href={outboundUrl(site.commercialLicenseUrl)} variant="ghost" size="md">
                Commercial license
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
              <span className="repo-license">PolyForm NC</span>
            </div>
            <p className="repo-lead">
              Open an issue with a bug or an idea. Pull requests are welcome — small, focused changes with a clear note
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
            <strong>Pencraft is made by Habiff.</strong> We build small, local-first tools: Pencraft for writing, and{' '}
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
