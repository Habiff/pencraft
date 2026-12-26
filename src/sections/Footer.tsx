import { ExternalIcon } from '../components/Icons'
import { Logo } from '../components/Logo'
import { ProductHuntBadge } from '../components/ProductHuntBadge'
import { productHunt, site } from '../content'
import { outboundUrl, shareLinks } from '../lib/campaign'

const productLinks = [
  { label: 'Compare with Grammarly', href: '#compare' },
  { label: 'Features', href: '#features' },
  { label: 'Videos', href: '#videos' },
  { label: 'Privacy & data flow', href: '#privacy' },
  { label: 'Privacy policy', href: site.privacyUrl },
  { label: 'Use cases', href: '#use-cases' },
  { label: 'Install', href: '#install' },
  { label: 'Uninstall', href: '#uninstall' },
  { label: 'FAQ', href: '#faq' },
]

const sourceLinks = [
  { label: 'GitHub repository', href: site.githubUrl },
  { label: 'Releases & checksums', href: site.releasesUrl },
  { label: 'MIT License', href: site.licenseUrl },
  { label: 'Licensing details', href: site.licensingUrl },
  { label: 'Third-party notices', href: site.noticesUrl },
  { label: 'Contributing', href: site.contributingUrl },
  { label: 'Security policy', href: site.securityUrl },
  { label: 'Scope matrix', href: site.scopeMatrixUrl },
]

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo byline />
            <p>
              A writing assistant for Windows 10/11. The source includes macOS code, but the v2.1.3 release has no
              macOS build.
            </p>
            <ProductHuntBadge />
          </div>

          <nav className="footer-col" aria-label="Product">
            <h3>Product</h3>
            <ul>
              {productLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="footer-col" aria-label="Source">
            <h3>Source</h3>
            <ul>
              {sourceLinks.map((link) => {
                const external = /^https?:\/\//.test(link.href)
                return (
                  <li key={link.href}>
                    <a
                      href={outboundUrl(link.href)}
                      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
                    >
                      {link.label}
                    </a>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="footer-col">
            <h3>Share &amp; contact</h3>
            <ul>
              {shareLinks.map((link) => (
                <li key={link.label}>
                  <a href={link.href} target="_blank" rel="noreferrer">
                    Share on {link.label}
                    <ExternalIcon />
                  </a>
                </li>
              ))}
              <li>
                <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
              </li>
              <li>
                <a href={`mailto:${site.generalEmail}`}>{site.generalEmail}</a>
              </li>
              <li>
                <a href={`mailto:${site.privacyEmail}`}>{site.privacyEmail}</a>
              </li>
              <li>
                <a href={`mailto:${site.commercialEmail}`}>{site.commercialEmail}</a>
              </li>
              <li>
                <a href={site.orgUrl} target="_blank" rel="noreferrer">
                  a product of habiff.si
                  <ExternalIcon />
                </a>
              </li>
              <li>
                <a href={site.rumeUrl} target="_blank" rel="noreferrer">
                  Rume by habiff.si
                  <ExternalIcon />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 habiff.si</span>
          <span>
            {productHunt.live ? 'Live on Product Hunt · ' : ''}MIT-licensed core
          </span>
          <span>Windows 10/11 · macOS build not in v2.1.3</span>
        </div>
      </div>
    </footer>
  )
}
