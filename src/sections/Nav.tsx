import { useState } from 'react'

import { Button } from '../components/Button'
import { Container } from '../components/Container'
import { GithubIcon } from '../components/GithubIcon'
import { CloseIcon, DownloadIcon, MenuIcon } from '../components/Icons'
import { Logo } from '../components/Logo'
import { navLinks, site } from '../content'

export function Nav() {
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper/85 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Logo />

        <nav aria-label="Sections" className="hidden items-center gap-7 lg:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[13.5px] font-semibold text-muted transition-colors hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href={site.githubUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Pencraft on GitHub"
            className="hidden size-9 place-items-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink sm:inline-grid"
          >
            <GithubIcon className="size-[17px]" />
          </a>
          <Button href={site.downloadUrl} target="_blank" rel="noreferrer" size="sm" className="hidden sm:inline-flex">
            <DownloadIcon />
            Download
          </Button>
          <button
            type="button"
            className="inline-grid size-10 place-items-center rounded-full text-ink transition-colors hover:bg-ink/5 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
          </button>
        </div>
      </Container>

      {open ? (
        <div id="mobile-nav" className="border-t border-line bg-paper lg:hidden">
          <Container className="flex flex-col gap-1 py-4">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-[15px] font-semibold text-ink transition-colors hover:bg-ink/5"
              >
                {link.label}
              </a>
            ))}
            <a
              href="#uninstall"
              onClick={() => setOpen(false)}
              className="rounded-xl px-3 py-2.5 text-[15px] font-semibold text-ink transition-colors hover:bg-ink/5"
            >
              Uninstall
            </a>
            <div className="mt-3 flex items-center gap-2 border-t border-line px-1 pt-4">
              <Button href={site.downloadUrl} target="_blank" rel="noreferrer" size="md" className="flex-1">
                <DownloadIcon />
                Download for Windows
              </Button>
              <a
                href={site.githubUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Pencraft on GitHub"
                className="inline-grid size-11 place-items-center rounded-full border border-line-strong bg-surface text-muted"
              >
                <GithubIcon className="size-[17px]" />
              </a>
            </div>
          </Container>
        </div>
      ) : null}
    </header>
  )
}
