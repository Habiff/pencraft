import { Container } from '../components/Container'
import { GithubIcon } from '../components/GithubIcon'
import { Logo } from '../components/Logo'
import { site } from '../content'

const productLinks = [
  { label: 'How it works', href: '#how' },
  { label: 'Videos', href: '#videos' },
  { label: 'Install', href: '#install' },
  { label: 'Uninstall', href: '#uninstall' },
]

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface py-12 sm:py-14">
      <Container>
        <div className="grid gap-10 sm:grid-cols-[1.2fr_0.8fr_0.9fr_0.9fr]">
          <div>
            <Logo />
            <p className="prose-p mt-3 max-w-[270px] text-[13.5px]">
              A calm writing assistant for Windows and macOS. Checks the text box you type in, and fixes mistakes with a click.
            </p>
          </div>

          <div>
            <h3 className="text-[11px] font-bold tracking-[0.13em] text-faint uppercase">Product</h3>
            <ul className="mt-3.5 space-y-2.5 text-[13.5px] font-medium text-muted">
              {productLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="transition-colors hover:text-ink">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-[11px] font-bold tracking-[0.13em] text-faint uppercase">Resources</h3>
            <ul className="mt-3.5 space-y-2.5 text-[13.5px] font-medium text-muted">
              <li>
                <a href={site.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-ink">
                  <GithubIcon className="size-3.5" />
                  GitHub
                </a>
              </li>
              <li>
                <a href={site.extensionUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-ink">
                  Browser extension
                </a>
              </li>
              <li>
                <a href={site.downloadUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-ink">
                  Download
                </a>
              </li>
              <li>
                <a href={site.noticesUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-ink">
                  Third-party notices
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-[11px] font-bold tracking-[0.13em] text-faint uppercase">License</h3>
            <ul className="mt-3.5 space-y-2.5 text-[13.5px] font-medium text-muted">
              <li>
                <a href={site.licenseUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-ink">
                  PolyForm Noncommercial 1.0.0
                </a>
              </li>
              <li>
                <a href={site.commercialLicenseUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-ink">
                  Commercial license
                </a>
              </li>
            </ul>
            <p className="mt-3.5 max-w-[220px] text-[12px] leading-relaxed text-faint">
              Public source, free for non-commercial use. Commercial license for business use.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-line pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Pencraft contributors. Free for Windows and macOS.</p>
          <p>Windows 10 &amp; 11 · macOS 13+ · Your words stay yours.</p>
        </div>
      </Container>
    </footer>
  )
}
