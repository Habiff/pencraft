import { AppWindow } from '../components/AppWindow'
import { CheckIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { aiConnectors, lightAiPoints, writingToolGroups } from '../content'
import { webp } from '../lib/img'

const BASE = import.meta.env.BASE_URL || '/pencraft/'
const shot = (name: string) => `${BASE.replace(/\/$/, '')}/screenshots/${name}`

export function Features() {
  return (
    <section id="features" className="section section-features">
      <div className="container">
        <SectionHead
          index="01"
          kicker="What Pencraft does"
          title={
            <>
              From a typo to <em>a finished draft.</em>
            </>
          }
          lead="Check a message in place or open Write to review a longer document."
        />

        <article className="feature-block">
          <div className="feature-copy">
            <p className="kicker">
              Fix as you type
            </p>
            <h3>
              The apps you <em>already use.</em>
            </h3>
            <p className="feature-body">
              Pencraft checks supported text fields in apps like Notepad, Word, Outlook, Teams, Pages and Mail. On
              Windows, hover an underline to see the fix card: every fix in that sentence lights up, and <strong>Fix sentence</strong> applies them all in one click (or Accept just one).
            </p>
            <ul className="feature-list">
              <li>
                <CheckIcon />
                Coloured underlines for spelling, grammar, clarity and style on Windows
              </li>
              <li>
                <CheckIcon />
                Fix card with Accept, Dismiss and Add to dictionary
              </li>
              <li>
                <CheckIcon />
                Fix count on the Pencraft bubble in every tracked field, empty or not
              </li>
              <li>
                <CheckIcon />
                On macOS, the bubble shows the count; inline underlines are Windows only
              </li>
              <li>
                <CheckIcon />
                Accepting a fix leaves the clipboard alone, and Ctrl+Z still undoes it in your app
              </li>
              <li>
                <CheckIcon />
                Pause all checks, or just the app in front of you, from the tray or menu bar
              </li>
            </ul>
            <p className="feature-hint">
              App hides its text? Select it and press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Space</kbd>. On a Mac, use{' '}
              <kbd>Cmd</kbd> instead of <kbd>Ctrl</kbd>.
            </p>
          </div>
          <div className="feature-media">
            <figure className="feature-figure">
              <img
                {...webp(shot('screenshot-live.jpg'), 1280)}
                sizes="(max-width: 760px) 92vw, 560px"
                alt="Pencraft live checking over Notepad: the sentence 'Teh quick brown fox jump over the lazy dog.' has a red underline under Teh and an orange underline under jump, a count pill showing 2, and the fix card reading Teh to The with Accept, Dismiss and Add to dictionary."
                width={1280}
                height={800}
                loading="lazy"
                decoding="async"
              />
              <figcaption>Real Pencraft fix card over Notepad. Sample sentence; actual Harper output.</figcaption>
            </figure>
          </div>
        </article>

        <article className="feature-block is-reverse">
          <div className="feature-copy">
            <p className="kicker">
              Write tab
            </p>
            <h3>
              A focused editor with <em>26 writing tools.</em>
            </h3>
            <p className="feature-body">
              Open <strong>Write</strong> for a quiet editor and local document library with live checks, word count,
              reading time, readability, tone, style advice, a local AI-style estimate and an originality check. Keep
              several documents with search and tags, save snapshots, and export or import plain text, Markdown or a
              JSON backup. Pick a tool, run it on your draft, then replace, append or copy the result. Your voice profile
              and style guide go with every request.
            </p>
            <ul className="feature-list">
              <li>
                <CheckIcon />
                26 tools in four groups: rewrite, write, understand, specialist
              </li>
              <li>
                <CheckIcon />
                Chat about the draft, and compare it with reference text you paste in
              </li>
              <li>
                <CheckIcon />
                Local document library with search, tags, snapshots and backup (plain text and Markdown)
              </li>
              <li>
                <CheckIcon />
                Opt-in local writing log per document: typed, pasted or inserted with AI
              </li>
              <li>
                <CheckIcon />
                The draft stays on your PC; no draft text is sent while no AI engine is selected
              </li>
            </ul>
            <div className="tool-groups">
              {writingToolGroups.map((group) => (
                <div key={group.group} className="tool-group">
                  <span className="tool-group-name">
                    {group.group} <small>{group.note}</small>
                  </span>
                  <span className="tool-group-list">{group.tools.join(' · ')}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="feature-media">
            <AppWindow
              src={shot('screenshot-write.jpg')}
              title="Pencraft — Write"
              alt="Pencraft Write tab showing a draft email to Maya, five built-in suggestions, writing insights and the 26-tool writing tools panel."
            />
          </div>
        </article>

        <article className="feature-block">
          <div className="feature-copy">
            <p className="kicker">
              AI on your terms
            </p>
            <h3>
              Bring your own model, <em>or none at all.</em>
            </h3>
            <p className="feature-body">
              Pencraft never bundles a model or downloads one without asking. Built-in checks run offline. When you
              want more, use Light AI on your CPU (Windows), sign in to an AI account you already pay for, connect a
              local model or API key, or buy optional Pencraft Cloud credits. Only one engine is active at a time.
            </p>
            <div className="ai-points">
              <div className="ai-point">
                <span className="ai-point-tag">Light AI</span>
                <ul>
                  {lightAiPoints.map((point) => (
                    <li key={point}>
                      <CheckIcon />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="ai-point">
                <span className="ai-point-tag">Your AI account or endpoint</span>
                <p>
                  Browser sign-in to <strong>GitHub Copilot</strong>, <strong>Claude</strong> or{' '}
                  <strong>ChatGPT</strong> with no API key. Or connect a local server such as Ollama or LM Studio, a key
                  already in your environment, or any OpenAI-compatible endpoint.
                </p>
                <div className="chip-row">
                  {aiConnectors.map((name) => (
                    <span key={name} className="chip">
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <p className="feature-hint">
              Built-in only (the default) and Turn AI off send nothing. Keys and tokens stay encrypted on your PC.
            </p>
          </div>
          <div className="feature-media">
            <AppWindow
              src={shot('screenshot-ai.jpg')}
              title="Pencraft — AI"
              alt="Pencraft AI tab with options to use your own AI account, run Light AI on your CPU, use a local model or API key, or turn AI off."
            />
          </div>
        </article>

        <div className="inside">
          <div className="inside-head">
            <p className="kicker">Also inside</p>
            <h3>
              Your progress, rules and <em>languages.</em>
            </h3>
          </div>
          <div className="inside-grid">
            <figure className="inside-figure inside-wide">
              <AppWindow
                src={shot('screenshot-home.jpg')}
                title="Pencraft — Home"
                alt="Pencraft Home tab with the Try it here test box showing five built-in suggestions for a sample sentence, and a Your last 7 days progress card."
              />
              <figcaption>
                <strong>Home.</strong> Try built-in checks without leaving the app and see your last 7 days, stored on
                this PC only.
              </figcaption>
            </figure>
            <div className="inside-stack">
              <figure className="inside-figure">
                <AppWindow
                  src={shot('screenshot-settings.jpg')}
                  title="Pencraft — Settings"
                  alt="Pencraft Settings tab with writing preferences, style guide, voice profile, live checking, browser extension and update controls."
                />
                <figcaption>
                  <strong>Settings.</strong> Live checking per app, personal dictionary, encrypted keys, updates and the
                  first-run tour.
                </figcaption>
              </figure>
              <figure className="inside-figure">
                <AppWindow
                  src={shot('screenshot-languages.jpg')}
                  title="Pencraft — Languages"
                  alt="Pencraft Languages tab with English (US), English (UK), Spanish, French, German and more language packs."
                />
                <figcaption>
                  <strong>Languages.</strong> English built in; 45 more languages with Hunspell packs, six bundled and
                  the rest one click away.
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
