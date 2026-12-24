import { Button } from '../components/Button'
import { Container } from '../components/Container'
import { HeroPreview } from '../components/HeroPreview'
import { DownloadIcon } from '../components/Icons'
import { site } from '../content'

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden pt-14 pb-14 sm:pt-20 sm:pb-20">
      <Container>
        <div className="mx-auto max-w-[790px] text-center">
          <p className="chip mx-auto">
            <span className="chip-dot text-accent" aria-hidden />
            New in 2.0 · Write tab, 26 AI writing tools, tone, snippets · Free
          </p>
          <h1 className="mt-6 text-[clamp(2.55rem,6vw,4.35rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-ink">
            Write your best, <span className="serif-accent text-accent">everywhere</span> you type.
          </h1>
          <p className="prose-p mx-auto mt-6 max-w-[610px] text-[17px] sm:text-[18.5px]">
            Pencraft checks the text box you type in, in any app on Windows or macOS. Review a fix, click Accept, keep writing.
            The new Write tab adds tone, readability, snippets and 26 AI writing tools. Built-in checks work offline, and AI is your choice.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button href={site.downloadUrl} target="_blank" rel="noreferrer" size="lg" className="w-full sm:w-auto">
              <DownloadIcon />
              Download for Windows &amp; macOS
            </Button>
            <Button href="#videos" variant="secondary" size="lg" className="w-full sm:w-auto">
              Watch the 80-second tour
            </Button>
          </div>
          <p className="mt-5 text-[12.5px] font-medium text-faint">
            Free on Windows 10 &amp; 11 and macOS 13+ · No Pencraft account · No GPU needed · Clipboard stays untouched
          </p>
        </div>

        <div className="mx-auto mt-12 max-w-[860px] sm:mt-16">
          <HeroPreview />
        </div>
      </Container>
    </section>
  )
}
