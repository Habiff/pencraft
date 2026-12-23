import { Container } from '../components/Container'
import { SectionHeading } from '../components/SectionHeading'
import { uninstallSteps } from '../content'

export function Uninstall() {
  return (
    <section id="uninstall" className="border-t border-line py-20 sm:py-24">
      <Container>
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <SectionHeading
              kicker="Uninstall"
              title={
                <>
                  Remove it <span className="serif-accent text-accent">cleanly.</span>
                </>
              }
              lead="No leftover services and no Pencraft account to close. Uninstall from Windows Settings whenever you like."
            />
            <div className="mt-7 rounded-2xl border border-line bg-surface p-5 text-[13px] leading-relaxed text-muted">
              <span className="font-semibold text-ink">Local data folder:</span>{' '}
              <code className="code-inline">%APPDATA%\Pencraft</code>
              <br />
              Holds settings, your personal dictionary and any Light AI files you downloaded.
            </div>
          </div>

          <ol className="grid gap-4 sm:grid-cols-2">
            {uninstallSteps.map((step, index) => (
              <li key={step.title} className="card flex flex-col p-5 sm:p-6">
                <span className="step-num !size-8 !text-[12.5px]" aria-hidden>
                  {index + 1}
                </span>
                <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.02em] text-ink">{step.title}</h3>
                <p className="prose-p mt-2 text-[13.5px]">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  )
}
