import { Container } from '../components/Container'
import { ExternalIcon } from '../components/Icons'
import { SectionHeading } from '../components/SectionHeading'
import { site, useCases } from '../content'

export function UseCases() {
  return (
    <section id="use-cases" className="py-20 sm:py-28">
      <Container>
        <SectionHeading
          kicker="Use cases"
          title={
            <>
              Wherever words <span className="serif-accent text-accent">matter.</span>
            </>
          }
          lead="If you type it on Windows, Pencraft can help you clean it up before you send, submit or save."
        />

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {useCases.map((item) => (
            <article key={item.title} className="card card-hover flex flex-col p-6">
              <span className="text-[11px] font-bold tracking-[0.13em] text-accent uppercase">{item.tag}</span>
              <h3 className="mt-3 text-[17.5px] font-semibold tracking-[-0.02em] text-ink">{item.title}</h3>
              <p className="prose-p mt-2 text-[14px]">{item.body}</p>
            </article>
          ))}
        </div>

        <div className="mt-6 grid gap-6 rounded-3xl border border-line bg-surface p-6 sm:p-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-12">
          <div>
            <p className="eyebrow">Browser extension</p>
            <h3 className="mt-3 text-[22px] font-semibold tracking-[-0.03em] text-ink">
              The same underlines on <span className="serif-accent text-accent">web pages.</span>
            </h3>
            <p className="prose-p mt-2.5 text-[14.5px]">
              The companion extension ships with the app and as ready zips on the release page. It adds underlines, the count
              pill, the fix card and a tone chip to web text boxes in Chrome, Edge, Firefox, Brave, Arc and Opera, plus
              snippet expansion in standard text areas and inputs.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
              <a
                href={site.extensionDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline"
              >
                Chrome / Edge (.zip)
                <ExternalIcon className="size-3.5" />
              </a>
              <a
                href={site.firefoxExtensionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline"
              >
                Firefox (.zip)
                <ExternalIcon className="size-3.5" />
              </a>
              <a
                href={site.extensionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:underline"
              >
                View source folder
                <ExternalIcon className="size-3.5" />
              </a>
            </div>
          </div>
          <ol className="space-y-3 rounded-2xl border border-line bg-paper p-4">
            {[
              'Chrome / Edge: open chrome://extensions (or edge://extensions), turn on Developer mode and choose “Load unpacked”. Firefox 121+: open about:debugging#/runtime/this-firefox and choose “Load Temporary Add-on”.',
              'Download the zip for your browser, unzip it, and pick the pencraft-extension folder (Chrome/Edge) or its manifest.json (Firefox). The same folder ships inside Pencraft under resources\\extension.',
              'Keep Pencraft running in the tray. Open the extension popup and paste your local bridge token from Pencraft Settings.',
              'Reload your web page and type. Hover an underline for the fix card, or click the corner badge to review all fixes.',
            ].map((line, index) => (
              <li key={line} className="flex items-start gap-3 text-[13.5px] text-ink">
                <span className="step-num !size-7 !text-[12px]" aria-hidden>
                  {index + 1}
                </span>
                <span className="pt-1">{line}</span>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  )
}
