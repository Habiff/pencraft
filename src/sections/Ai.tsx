import { Container } from '../components/Container'
import { CheckIcon, CpuIcon, LockIcon, SparkIcon } from '../components/Icons'
import { SectionHeading } from '../components/SectionHeading'

const lightAi = [
  'Downloaded in one click from inside the app',
  'llama.cpp runtime plus Qwen2.5 1.5B: about 1 GB',
  'Runs on your CPU; no graphics card needed',
  'Cancel the download or remove the model at any time',
]

const writingTools: Array<{ group: string; tools: string[] }> = [
  { group: 'Rewrite', tools: ['Improve', 'Shorten', 'Expand', 'Simplify', 'Professional', 'Casual', 'Confident', 'Friendly', 'Persuasive', 'Academic', 'Humanize'] },
  { group: 'Write', tools: ['Draft', 'Reply', 'Email', 'Continue', 'Titles', 'Outline', 'Brainstorm'] },
  { group: 'Understand', tools: ['Summarize', 'Key points', 'Meeting notes', 'Translate', 'Explain'] },
  { group: 'Specialist', tools: ['Reader reactions', 'Grade', 'Custom instruction'] },
]

const connectors = [
  'GitHub Copilot · browser sign-in',
  'Claude · browser sign-in',
  'ChatGPT · browser sign-in',
  'Ollama and LM Studio',
  'OpenAI-compatible APIs',
  'Google Gemini',
  'xAI · Grok',
  'Groq',
  'OpenRouter',
  'DeepSeek',
  'Mistral',
]

export function Ai() {
  return (
    <section id="ai" className="border-y border-line bg-surface py-20 sm:py-28">
      <Container>
        <SectionHeading
          kicker="AI, on your terms"
          title={
            <>
              Small installer. <span className="serif-accent text-accent">Optional AI.</span>
            </>
          }
          lead="Pencraft never bundles a model or downloads one behind your back. Use Light AI, connect AI you already have, or stay with built-in checks only. When AI is on, the Write tab adds 26 writing tools and chat."
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <article className="card flex flex-col p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                <CpuIcon className="size-5" />
              </span>
              <span className="chip">Not bundled</span>
            </div>
            <h3 className="mt-5 text-[21px] font-semibold tracking-[-0.025em] text-ink">Light AI, when you want it</h3>
            <p className="prose-p mt-2 text-[14.5px]">
              Deeper suggestions for wording, clarity and tone. Add it from the AI tab whenever you like and it
              stays on your PC.
            </p>
            <ul className="mt-5 space-y-2.5">
              {lightAi.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[14px] text-ink">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="card flex flex-col p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-grid size-11 place-items-center rounded-2xl bg-[#eef0fb] text-clarity">
                <SparkIcon className="size-5" />
              </span>
              <span className="chip">Sign in or connect</span>
            </div>
            <h3 className="mt-5 text-[21px] font-semibold tracking-[-0.025em] text-ink">Your AI account, no key to copy</h3>
            <p className="prose-p mt-2 text-[14.5px]">
              Sign in to GitHub Copilot, Claude or ChatGPT in your browser and use the plan you already pay for. Prefer
              an API key or a local model? Pencraft also finds servers and keys on your PC, or you can connect one by
              hand.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {connectors.map((name) => (
                <span key={name} className="chip !bg-paper">
                  {name}
                </span>
              ))}
            </div>
            <p className="prose-p mt-5 text-[13px]">
              Tokens and keys stay on your computer and are stored encrypted. You can also connect any
              OpenAI-compatible endpoint by hand with its base URL, model name and key.
            </p>
          </article>
        </div>

        <div className="card mt-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Write tab</p>
              <h3 className="mt-2 text-[21px] font-semibold tracking-[-0.025em] text-ink">26 writing tools next to your draft</h3>
              <p className="prose-p mt-2 max-w-[640px] text-[14.5px]">
                Pick a tool, run it on your editor text, then replace, append or copy the result. Your tone, role, audience and
                style-guide terms go with each request. Chat about the draft, and see tone, readability, an AI-style estimate,
                local originality and authorship beside it.
              </p>
            </div>
            <span className="chip">Uses your selected AI engine</span>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {writingTools.map((group) => (
              <div key={group.group}>
                <h4 className="text-[12px] font-bold tracking-[0.1em] text-accent uppercase">{group.group}</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {group.tools.map((tool) => (
                    <span key={tool} className="chip !bg-paper">
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-4 rounded-3xl border border-line bg-paper p-6 sm:flex-row sm:items-center sm:gap-5 sm:p-7">
          <span className="inline-grid size-11 shrink-0 place-items-center rounded-2xl bg-surface text-accent shadow-[inset_0_0_0_1px_rgb(17_20_19/0.08)]">
            <LockIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[16.5px] font-semibold tracking-[-0.02em] text-ink">No AI at all? That works too.</h3>
            <p className="prose-p mt-1 text-[14px]">
              Built-in spelling and grammar run offline with Harper and Hunspell. Switch to built-in checks only or
              offline mode in Settings, and nothing is sent anywhere.
            </p>
          </div>
        </div>
      </Container>
    </section>
  )
}
