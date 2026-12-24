import { faqs } from './content'
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'

import { App } from './App'

/** Used at build time only: renders the page to static HTML so it paints before JavaScript loads. */
export function render(): string {
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

export const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqs.map(({ question, answer }) => ({
    '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
  })),
}
