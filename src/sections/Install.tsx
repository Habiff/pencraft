import { Button } from '../components/Button'
import { Container } from '../components/Container'
import { DownloadIcon, ExternalIcon } from '../components/Icons'
import { SectionHeading } from '../components/SectionHeading'
import { installSteps, site } from '../content'

export function Install() {
  return (
    <section id="install" className="py-20 sm:py-28">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[0.88fr_1.12fr] lg:gap-16">
          <div>
            <SectionHeading
              kicker="Install"
              title={
                <>
                  Ready in <span className="serif-accent text-accent">a minute.</span>
                </>
              }
              lead="A small download, a short first-run tour, and Pencraft waits in your tray or menu bar."
            />

            <div className="card mt-8 p-6 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[13px] font-semibold text-ink">{site.installerName}</span>
                <span className="chip !py-1 !text-[11px]">Windows · 64-bit</span>
              </div>
              <p className="prose-p mt-3 text-[14px]">
                Download the latest release from GitHub. Free for personal and other non-commercial use.
              </p>
              <Button href={site.downloadUrl} target="_blank" rel="noreferrer" size="lg" className="mt-5 w-full">
                <DownloadIcon />
                Download for Windows
              </Button>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Button href={site.macArmUrl} target="_blank" rel="noreferrer" variant="secondary" size="md">
                  <DownloadIcon />
                  macOS · Apple Silicon
                </Button>
                <Button href={site.macIntelUrl} target="_blank" rel="noreferrer" variant="secondary" size="md">
                  <DownloadIcon />
                  macOS · Intel
                </Button>
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-faint">
                macOS 13 or newer. Apple Silicon covers M1, M2, M3, M4 and newer chips. Both builds are unsigned for now: right-click the app and choose Open the first time, then allow Accessibility access for live checking.
              </p>
              <a
                href={`${site.githubUrl}/releases`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-accent hover:underline"
              >
                See all releases
                <ExternalIcon className="size-3.5" />
              </a>
            </div>
          </div>

          <div>
            <ol className="relative">
              {installSteps.map((step, index) => (
                <li key={step.title} className="relative flex gap-5 pb-8 last:pb-0">
                  {index < installSteps.length - 1 ? (
                    <span className="absolute top-9 left-[17px] h-[calc(100%-28px)] w-px bg-line" aria-hidden />
                  ) : null}
                  <span className="step-num" aria-hidden>
                    {index + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{step.title}</h3>
                    <p className="prose-p mt-2 text-[14.5px]">{step.body}</p>
                    {step.hint ? <p className="mt-2.5 text-[12.5px] font-semibold text-accent">{step.hint}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Container>
    </section>
  )
}
