import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import { Trial } from './components/BlindTest.tsx'
import { receipt, type Subjects } from './core/study.ts'
import type { Vote } from './core/project.ts'
import { pairing } from './core/feedback.ts'
import './studio.css'
import './panels.css'
import './labs.css'
import './responsive.css'

declare global {
  interface Window {
    __SUBJECTS__: Subjects
  }
}
const items = window.__SUBJECTS__
function save(v: Vote) {
  const blob = new Blob([JSON.stringify(receipt(items, v))], { type: 'application/json' })
  const a = document.createElement('a')
  const href = (a.href = URL.createObjectURL(blob))
  a.download = 'Playfold-' + v.id.slice(0, 8) + '.feedback.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
function Anonymous() {
  const [pair, set] = useState(() => pairing([], items[0].id, items[1].id))
  return (
    <Trial
      key={pair[0]}
      pair={pair}
      versions={items}
      images={window.__ART__!}
      submit={save}
      close={() => set([pair[1], pair[0]])}
      portable
    />
  )
}
createRoot(document.getElementById('root')!).render(<Anonymous />)
