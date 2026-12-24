import { DownloadIcon, ExternalIcon, GlobeIcon, PlusIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { site, useCases } from '../content'
import { outboundUrl } from '../lib/campaign'

const extensionSteps = [
  {
    title: 'Get the extension',
    body: 'It ships inside the installed app under resources\\extension (Windows) or Contents/Resources/extension (macOS). Or download a ready zip from the GitHub release.',
  },
  {
    title: 'Load it in your browser',
    body: 'Chrome, Edge, Brave, Arc and Opera: open chrome://extensions or edge://extensions, turn on Developer mode, choose Load unpacked and pick the pencraft-extension folder. Firefox 121+: open about:debugging#/runtime/this-firefox, choose Load Temporary Add-on and pick manifest.json in the Firefox folder.',
  },
  {
    title: 'Paste your local bridge token',
    body: 'Copy the token from Pencraft Settings and paste it into the extension. It only talks to Pencraft on 127.0.0.1.',
  },
  {
    title: 'Use it on web pages',
    body: 'Gmail, Google Docs, social posts and forms get underlines, the fix card and the bubble, plus a tone chip and snippet expansion. Click the bubble to review fixes or draft with your AI, drag it aside, or turn it off for that site. Type a backslash at the start of a word for the snippet picker, or a shortcut such as ;addr to expand as you type. Snippets work in text areas and inputs; contenteditable pages do not take snippet expansion.',
  },
]

export function UseCases() {
  return (
    <section id="use-cases" className="section section-usecases">
      <div className="container">
        <SectionHead
          index="05"
          kicker="Use cases"
          title={
            <>
              Wherever words <em>matter.</em>
            </>
          }
          lead="If you type it on Windows or macOS, Pencraft can help you clean it up before you send, submit or save."
        />

        <ul className="usecase-grid">
          {useCases.map((item, index) => (
            <li key={item.title} className={index === useCases.length - 1 ? 'is-wide' : undefined}>
              <span className="usecase-tag">{item.tag}</span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>

        <div className="ext-panel">
          <div className="ext-copy">
            <p className="kicker">Browser extension</p>
            <h3>
              The same underlines on <em>web pages.</em>
            </h3>
            <p>
              Bring Pencraft to Gmail, Google Docs and online forms. The extension is included: no store account, no
              extra sign-up. It connects only to the Pencraft app on your own computer.
            </p>
            <div className="ext-links">
              <a href={outboundUrl(site.extensionDownloadUrl)} target="_blank" rel="noreferrer" className="ext-link">
                <DownloadIcon />
                Chrome, Edge, Brave, Arc &amp; Opera zip
              </a>
              <a href={outboundUrl(site.firefoxExtensionUrl)} target="_blank" rel="noreferrer" className="ext-link">
                <DownloadIcon />
                Firefox zip
              </a>
              <a href={outboundUrl(site.extensionUrl)} target="_blank" rel="noreferrer" className="ext-link">
                <ExternalIcon />
                Extension source
              </a>
            </div>
          </div>
          <ol className="ext-steps">
            {extensionSteps.map((step) => (
              <li key={step.title}>
                <span className="ext-step-mark" aria-hidden>
                  <PlusIcon />
                </span>
                <div>
                  <h4>{step.title}</h4>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="lang-strip">
          <span className="lang-icon" aria-hidden>
            <GlobeIcon />
          </span>
          <div>
            <h3>English in full, 45 more languages for spelling.</h3>
            <p>
              English (US and UK) gets full offline grammar, spelling and style checks. Spanish, French, German,
              Portuguese (Brazil), Italian and Dutch are bundled with Hunspell spelling packs and safe rules; 39 more
              languages download in one click from the <strong>Languages</strong> tab. For other languages, the app
              falls back to English rules where safe.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
