import { SectionHead } from '../components/SectionHead'
import { uninstallSteps } from '../content'

export function Uninstall() {
  return (
    <section id="uninstall" className="section section-uninstall">
      <div className="container">
        <SectionHead
          kicker="Uninstall"
          title={
            <>
              Remove it cleanly. <em>Take your data too.</em>
            </>
          }
          lead="No local account to cancel and no phone call. These are the whole steps for Windows; macOS source builds use the same local data cleanup."
        />
        <ol className="uninstall-grid">
          {uninstallSteps.map((step, index) => (
            <li key={step.title}>
              <span className="uninstall-num" aria-hidden>
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
