import { Ai } from './sections/Ai'
import { Faq } from './sections/Faq'
import { Footer } from './sections/Footer'
import { Hero } from './sections/Hero'
import { HowItWorks } from './sections/HowItWorks'
import { Install } from './sections/Install'
import { LicenseSection } from './sections/LicenseSection'
import { Nav } from './sections/Nav'
import { Uninstall } from './sections/Uninstall'
import { UseCases } from './sections/UseCases'
import { Videos } from './sections/Videos'

export function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <Videos />
        <Install />
        <Ai />
        <UseCases />
        <Uninstall />
        <LicenseSection />
        <Faq />
      </main>
      <Footer />
    </>
  )
}
