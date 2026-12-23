import { Container } from '../components/Container'
import { SectionHeading } from '../components/SectionHeading'
import { howSteps } from '../content'

const keys = ['Ctrl', 'Shift', 'Space']

export function HowItWorks() {
  return (
    <section id="how" className="border-t border-line py-20 sm:py-28">
      <Container>
        <SectionHeading
          kicker="How it works"
          title={
            <>
              Type. <span className="serif-accent text-accent">Hover.</span> Accept.
            </>
          }
          lead="No selecting text. No copy and paste. Pencraft works quietly inside the app you are already writing in."
        />

        <ol className="mt-12 grid gap-5 md:grid-cols-2">
          {howSteps.map((step, index) => (
            <li key={step.title} className="card card-hover p-6 sm:p-7">
              <div className="flex items-start gap-4">
                <span className="step-num" aria-hidden>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{step.title}</h3>
                  <p className="prose-p mt-2 text-[14.5px]">{step.body}</p>
                  {step.hint ? <p className="mt-4 text-[12.5px] font-semibold text-accent">{step.hint}</p> : null}
                </div>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <div className="card p-6 sm:p-7">
            <div className="flex items-center gap-2.5">
              <span className="chip !border-transparent !bg-accent-soft !text-accent">Tray menu</span>
            </div>
            <h3 className="mt-4 text-[16.5px] font-semibold tracking-[-0.02em] text-ink">Pause in one click</h3>
            <p className="prose-p mt-1.5 text-[14px]">
              Pause live checking for a moment, or pause just for the app in front of you. Pencraft resumes when you
              are ready. Closing the dashboard keeps it running in the tray.
            </p>
            <div className="mt-5 space-y-2 rounded-2xl border border-line bg-paper p-3 text-[13px] font-medium text-ink">
              <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 shadow-[0_1px_0_rgb(17_20_19/0.04)]">
                <span>Pause live checking</span>
                <span className="size-3.5 rounded-[4px] border border-line-strong" aria-hidden />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 shadow-[0_1px_0_rgb(17_20_19/0.04)]">
                <span>Pause for Notepad</span>
                <span className="text-faint">Pause now</span>
              </div>
            </div>
          </div>

          <div className="card p-6 sm:p-7">
            <div className="flex items-center gap-2.5">
              <span className="chip !border-transparent !bg-accent-soft !text-accent">Optional fallback</span>
            </div>
            <h3 className="mt-4 text-[16.5px] font-semibold tracking-[-0.02em] text-ink">Shortcut capture, when you want it</h3>
            <p className="prose-p mt-1.5 text-[14px]">
              Some apps do not share their text with live checking. For those, select the text and press one shortcut.
              The review panel opens beside your work and replaces only the text you picked.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink">
              {keys.map((key, index) => (
                <span key={key} className="flex items-center gap-2">
                  <kbd className="rounded-lg border border-line-strong border-b-2 bg-surface px-3 py-1.5 font-sans shadow-[0_1px_0_rgb(17_20_19/0.06)]">
                    {key}
                  </kbd>
                  {index < keys.length - 1 ? <span className="text-faint">+</span> : null}
                </span>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] text-faint">Clipboard untouched here too. Undo still works in your app.</p>
          </div>
        </div>
      </Container>
    </section>
  )
}
