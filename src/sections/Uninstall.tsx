import { uninstallSteps } from '../content'

export function Uninstall() {
  return (
    <section id="uninstall" className="section section-uninstall">
      <div className="container">
        <details className="removal"><summary>How to uninstall Pencraft</summary>
          }
          lead="Remove the desktop app and browser extension separately."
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
        </details>
      </div>
    </section>
  )
}
