import { DownloadIcon, ExternalIcon, GlobeIcon, PlusIcon } from '../components/Icons'
import { SectionHead } from '../components/SectionHead'
import { site } from '../content'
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
    body: 'Focus a supported field to see suggestions. Some sites use custom editors that cannot display underlines.',
  },
]

export function UseCases() {
  return (
    <section id="use-cases" className="section section-usecases">
      <div className="container">
        <SectionHead
          index="05"
          kicker="Browser extension"
          title={
            <>
              Check your writing <em>in the browser.</em>
            </>
          }

        />



        <div className="ext-panel">
          <div className="ext-copy">

            <h3>
              The same underlines on <em>web pages.</em>
            </h3>
            <p>
              Check email drafts and online forms. The extension is included: no store account, no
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
            <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>
              Side-load the zips from release v{site.version}. Checksums:{' '}
              <a href={outboundUrl(site.extensionShaUrl)} target="_blank" rel="noreferrer">
                Chromium
              </a>{' '}
              ·{' '}
              <a href={outboundUrl(site.firefoxExtensionShaUrl)} target="_blank" rel="noreferrer">
                Firefox
              </a>
              . Tested with Chromium 161 on a local test bridge only; Firefox and real sites are untested in this candidate.
            </p>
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
