import { useState } from 'react'
import { createRoot } from 'react-dom/client'

function ControlledApp() {
  const [notes, setNotes] = useState('')
  const [subject, setSubject] = useState('')
  window.__reactEvents = []
  return (
    <div>
      <label htmlFor="react-ta">React controlled textarea</label>
      <textarea
        id="react-ta"
        rows={3}
        aria-label="React notes"
        value={notes}
        onChange={(event) => {
          window.__reactEvents.push({ field: 'ta', value: event.target.value })
          setNotes(event.target.value)
        }}
      />
      <label htmlFor="react-inp">React controlled input</label>
      <input
        id="react-inp"
        type="text"
        aria-label="React subject"
        value={subject}
        onChange={(event) => {
          window.__reactEvents.push({ field: 'inp', value: event.target.value })
          setSubject(event.target.value)
        }}
      />
      <output id="react-state" data-notes={notes} data-subject={subject}>
        {JSON.stringify({ notes, subject })}
      </output>
    </div>
  )
}

createRoot(document.getElementById('react-root')).render(<ControlledApp />)
