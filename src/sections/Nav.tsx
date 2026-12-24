import { useState } from 'react'

import { Button } from '../components/Button'
import { GithubIcon } from '../components/GithubIcon'
import { CloseIcon, DownloadIcon, MenuIcon } from '../components/Icons'
import { Logo } from '../components/Logo'
import { StarButton } from '../components/StarButton'
import { navLinks, site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function Nav() {
  const [open, setOpen] = useState(false)

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Logo byline />

        <nav aria-label="Sections" className="nav-links">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <a
            href={outboundUrl(site.githubUrl)}
            target="_blank"
            rel="noreferrer"
            aria-label="Pencraft on GitHub"
            className="nav-icon-link"
          >
            <GithubIcon />
          </a>
          <StarButton size="sm" variant="secondary" className="nav-star" label="Star" />
          <Button href={outboundUrl(site.windowsUrl)} size="sm" className="nav-download">
            <DownloadIcon />
            Download
          </Button>
          <button
            type="button"
            className="nav-menu-btn"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {open ? (
        <div id="mobile-nav" className="mobile-nav">
          <div className="container">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
                {link.label}
              </a>
            ))}
            <a href="#community" onClick={() => setOpen(false)}>
              Community &amp; license
            </a>
            <a href="#uninstall" onClick={() => setOpen(false)}>
              Uninstall
            </a>
            <div className="mobile-nav-cta">
              <Button href={outboundUrl(site.windowsUrl)} size="md" className="flex-1">
                <DownloadIcon />
                Download for Windows
              </Button>
              <StarButton size="md" variant="secondary" label="Star" />
            </div>
            <a className="mobile-nav-gh" href={outboundUrl(site.githubUrl)} target="_blank" rel="noreferrer">
              <GithubIcon />
              github.com/Habiff/pencraft
            </a>
          </div>
        </div>
      ) : null}
    </header>
  )
}
