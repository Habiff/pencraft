import { CloudOffIcon, CpuIcon, GlobeIcon, LockIcon, MonitorIcon, ShieldIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { howSteps, site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function Privacy() {
  return (
    <section id="privacy" className="section section-ink">
      <div className="container">
        <SectionHead
          kicker="Privacy & how it works"
          title={
            <>
              Your words stay <em>on your PC.</em>
            </>
          }
          lead="The local core — built-in checks and local Light AI — stays on your computer and needs no account. Optional hosted AI is separate: BYOK sends text to the provider you choose, and Pencraft Cloud uses a GitHub account and credits to send text to its hosted service and upstream model provider. The website uses Google Analytics via Google Tag Manager; the app and extension send no telemetry."
          className="section-head-light"
        />

        <div className="privacy-grid">
          <div className="privacy-steps">
            <ol className="how-list">
              {howSteps.map((step, index) => (
                <li key={step.title}>
                  <span className="how-num" aria-hidden>
                    {index + 1}
                  </span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                    {step.hint ? <p className="how-hint">{step.hint}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
            <div className="privacy-notes">
              <div>
                <CloudOffIcon />
                <div>
                  <strong>One click to pause</strong>
                  <span>Pause all checks, or only the app in front of you, from the tray or menu bar.</span>
                </div>
              </div>
              <div>
                <GlobeIcon />
                <div>
                  <strong>Local core needs no internet</strong>
                  <span>Press Turn AI off in the AI tab and AI is skipped. Built-in checks keep working. BYOK hosted AI and Pencraft Cloud need internet.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flow-card">
            <div className="flow-head">
              <div>
                <p className="kicker">Plain-language data flow</p>
                <h3>Where your text goes</h3>
              </div>
              <span className="flow-pill">
                <ShieldIcon />
                Local by default
              </span>
            </div>

            <ol className="flow-list">
              <li className="flow-step">
                <span className="flow-node">
                  <MonitorIcon />
                </span>
                <div>
                  <h4>You type in a supported text field</h4>
                  <p>Notepad, Word, Outlook, Teams, or a web page with the browser extension.</p>
                </div>
              </li>
              <li className="flow-step">
                <span className="flow-node is-accent">
                  <CpuIcon />
                </span>
                <div>
                  <h4>Pencraft's local core checks it on your PC</h4>
                  <p>
                    Harper and Hunspell check spelling, grammar, clarity and your style guide. Your voice profile, personal
                    dictionary and progress stats live in your local data folder. This local core needs no account and
                    sends no telemetry.
                  </p>
                  <div className="chip-row">
                    <span className="chip chip-dark">Local core</span>
                    <span className="chip chip-dark">Built-in checks</span>
                    <span className="chip chip-dark">Personal dictionary</span>
                    <span className="chip chip-dark">Insights</span>
                    <span className="chip chip-dark">Light AI · local</span>
                  </div>
                </div>
              </li>
              <li className="flow-branch">
                <p className="flow-branch-label">Only if you choose hosted AI</p>
                <div className="flow-options">
                  <div className="flow-option">
                    <span className="flow-option-tag">BYOK hosted AI (your own account or API key)</span>
                    <p>
                      GitHub Copilot, Claude, ChatGPT, an API key, or a server you configure. Bring your own key (BYOK)
                      and text goes from your PC to that provider only, never to Habiff.
                    </p>
                  </div>
                  <div className="flow-option">
                    <span className="flow-option-tag">Pencraft Cloud (optional account + credits)</span>
                    <p>
                      Sign in with GitHub, buy credits through Stripe, and use hosted AI. Pencraft Cloud keeps an account
                      identifier, credit balance and payment records. Cloud AI requests send your text to Pencraft Cloud
                      and its upstream model provider.
                    </p>
                  </div>
                  <div className="flow-option">
                    <span className="flow-option-tag">A model on your own machine</span>
                    <p>Light AI, Ollama or LM Studio runs on 127.0.0.1. Nothing leaves the computer at all.</p>
                  </div>
                </div>
              </li>
            </ol>

            <div className="flow-foot">
              <div className="flow-foot-row">
                <ShieldIcon />
                <p>
                  <strong>No account for the local core. No app or extension telemetry.</strong> The browser extension
                  talks only to Pencraft on 127.0.0.1 with a local token. API keys are stored encrypted with your system
                  keystore. Optional Pencraft Cloud uses a GitHub account; this website uses Google Analytics via Google
                  Tag Manager (see the privacy policy). The core outside ee/ is MIT-licensed; Pencraft Teams is
                  commercial.
                </p>
              </div>
              <div className="flow-foot-row">
                <LockIcon />
                <p>
                  <strong>You press accept.</strong> Pencraft marks text and suggests fixes; it does not rewrite your
                  field without a click. Parser tests never write to your documents.{' '}
                  <a href={outboundUrl(site.githubUrl)} target="_blank" rel="noreferrer">
                    Read the source
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
