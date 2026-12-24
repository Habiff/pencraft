// The Pencraft leaf-pen mark, drawn in the current text colour.

export function PenMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z" />
      <path d="M5.6 18.4 11.8 12" />
    </svg>
  )
}
