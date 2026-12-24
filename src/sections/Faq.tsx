import { PlusIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { faqs, site } from '../content'

export function Faq() {
  return (
    <section id="faq" className="section section-faq">
      <div className="container faq-grid">
        <div className="faq-aside">
          <SectionHead
            index="08"
            kicker="FAQ"
            title={
              <>
                Questions, <em>answered.</em>
              </>
            }
            lead="Still unsure about something? Send a note and we will add the answer here."
          />
          <div className="faq-contact">
            <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
            <a href={site.issuesUrl} target="_blank" rel="noreferrer">
              Open an issue
            </a>
          </div>
        </div>

        <div className="faq-list">
          {faqs.map((item) => (
            <details key={item.question} className="faq-item">
              <summary>
                <span>{item.question}</span>
                <span className="faq-icon" aria-hidden>
                  <PlusIcon />
                </span>
              </summary>
              <div className="faq-answer">
                <p>{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
