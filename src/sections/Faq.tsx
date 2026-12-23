import { Container } from '../components/Container'
import { PlusIcon } from '../components/Icons'
import { SectionHeading } from '../components/SectionHeading'
import { faqs } from '../content'

export function Faq() {
  return (
    <section id="faq" className="border-t border-line py-20 sm:py-28">
      <Container>
        <SectionHeading
          align="center"
          kicker="FAQ"
          title={
            <>
              Questions, <span className="serif-accent text-accent">answered.</span>
            </>
          }
        />
        <div className="mx-auto mt-10 max-w-[780px] divide-y divide-line border-y border-line">
          {faqs.map((item) => (
            <details key={item.question} className="faq-item group py-5">
              <summary className="flex items-center justify-between gap-4 text-[16px] font-semibold tracking-[-0.015em] text-ink">
                <span>{item.question}</span>
                <span className="faq-plus inline-grid size-7 shrink-0 place-items-center rounded-full border border-line text-muted group-open:text-ink">
                  <PlusIcon className="size-3.5" />
                </span>
              </summary>
              <p className="prose-p mt-3 max-w-[680px] text-[14.5px]">{item.answer}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  )
}
