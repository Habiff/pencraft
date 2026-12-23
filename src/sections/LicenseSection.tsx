import { Container } from '../components/Container'
import { ArrowRightIcon, CheckIcon } from '../components/Icons'
import { site } from '../content'

const points = [
  'Free for personal, educational and other non-commercial use',
  'Commercial license for business use',
  'No account, no telemetry, no bundled AI model',
  'Third-party components keep their own licenses',
]

export function LicenseSection() {
  return (
    <section id="license" className="py-20 sm:py-28">
      <Container>
        <div className="relative overflow-hidden rounded-[30px] bg-ink px-6 py-10 text-[#f1f4f0] sm:px-10 sm:py-14 lg:px-14">
          <div className="pointer-events-none absolute -top-24 -right-24 size-[360px] rounded-full bg-accent/30 blur-[110px]" aria-hidden />
          <div className="relative grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
            <div>
              <p className="eyebrow !text-lime">License</p>
              <h2 className="mt-4 text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-white">
                Public source. <span className="serif-accent text-lime">Free for people.</span> Licensed for business.
              </h2>
              <p className="mt-5 max-w-[540px] text-[15.5px] leading-relaxed text-[#c3ccc5]">
                Pencraft’s source code is public and free for non-commercial use under the PolyForm Noncommercial
                License 1.0.0. Business or commercial use requires a commercial license.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href={site.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-md bg-lime text-ink hover:bg-white"
                >
                  Read the license
                  <ArrowRightIcon />
                </a>
                <a
                  href={site.commercialLicenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-md border border-white/20 bg-white/5 text-white hover:border-white/40 hover:bg-white/10"
                >
                  Commercial license
                </a>
              </div>
              <p className="mt-7 max-w-[560px] text-[12px] leading-relaxed text-[#8e9a92]">
                Built-in checks use Harper (Apache-2.0) and Hunspell-ASM (MIT) with dictionaries under their own
                licenses. Light AI downloads llama.cpp (MIT) and Qwen2.5 (Apache-2.0) only when you ask, so no model is
                bundled. See the{' '}
                <a href={site.noticesUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">
                  third-party notices
                </a>
                .
              </p>
            </div>

            <div className="flex flex-col justify-center gap-5">
              <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-6">
                <p className="font-mono text-[12.5px] font-semibold tracking-wide text-lime">PolyForm Noncommercial 1.0.0</p>
                <p className="mt-1.5 text-[13px] text-[#aab6ae]">Project license · source available</p>
                <ul className="mt-5 space-y-3">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-[#e6ece8]">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-lime" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-[12px] leading-relaxed text-[#8e9a92]">
                This is source-available software, not OSI-approved open source. Read the license text before using
                Pencraft in a business.
              </p>
            </div>
          </div>
        </div>
      </Container>
    </section>
  )
}
