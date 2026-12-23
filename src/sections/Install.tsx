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
              lead="A small installer, a short first-run tour, and Pencraft is waiting in your system tray."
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
