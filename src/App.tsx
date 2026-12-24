import { Cloud } from './sections/Cloud'
import { Community } from './sections/Community'
import { Compare } from './sections/Compare'
import { Faq } from './sections/Faq'
import { Features } from './sections/Features'
import { FinalCta } from './sections/FinalCta'
import { Footer } from './sections/Footer'
import { Hero } from './sections/Hero'
import { Install } from './sections/Install'
import { Nav } from './sections/Nav'
import { Privacy } from './sections/Privacy'
import { Uninstall } from './sections/Uninstall'
import { UseCases } from './sections/UseCases'
import { Videos } from './sections/Videos'

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <Compare />
        <Features />
        <Videos />
        <Privacy />
        <Cloud />
        <UseCases />
        <Install />
        <Uninstall />
        <Community />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  )
}
