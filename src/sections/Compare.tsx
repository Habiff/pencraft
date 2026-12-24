import { ExternalIcon } from '../components/Icons'
import { LogoMark } from '../components/Logo'
import { SectionHead } from '../components/SectionHead'
import { compareNote, compareRows, grammarlySources, site } from '../content'
import { outboundUrl } from '../lib/campaign'

export function Compare() {
  return (
    <section id="compare" className="section section-compare">
      <div className="container">
        <SectionHead
          index="01"
          kicker="Compare"
          title={
            <>
              Pencraft vs <em>Grammarly.</em>
            </>
          }
          lead="Both check your writing. The difference is where your words go, who owns the tool, and what it costs."
        />

        <p className="compare-hint">Swipe the table sideways to see all three columns →</p>
        <div className="compare-wrap">
          <table className="compare-table">
            <caption className="sr-only">Pencraft compared with Grammarly</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Feature</span>
                </th>
                <th scope="col" className="col-pencraft">
                  <span className="compare-brand">
                    <LogoMark className="compare-mark" />
                    Pencraft
                  </span>
                </th>
                <th scope="col">Grammarly</th>
              </tr>
            </thead>
            <tbody>
              {compareRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="col-pencraft">{row.pencraft}</td>
                  <td>{row.grammarly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="compare-foot">
          <p>{compareNote}</p>
          <div className="compare-links">
            {grammarlySources.map((source) => (
              <a key={source.href} href={source.href} target="_blank" rel="noreferrer">
                {source.label}
                <ExternalIcon />
              </a>
            ))}
            <a href={outboundUrl(site.scopeMatrixUrl)} target="_blank" rel="noreferrer">
              190-item scope matrix
              <ExternalIcon />
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
