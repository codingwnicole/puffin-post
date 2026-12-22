import { useState, type ComponentType } from 'react'

type Tool = ComponentType<{ copy: (value: string, message: string) => void }>

// A writing tool whose code and lists download the first time it is opened. Closing it keeps what is on screen.
export function ToolCard({ id, title, load, toolKey, copy }: { id: string; title: string; load: () => Promise<Tool>; toolKey: string; copy: (value: string, message: string) => void }) {
  const [tool, setTool] = useState<Tool | null>(null), [error, setError] = useState('')
  function open() {
    if (tool) return
    setError('')
    load().then(next => setTool(() => next)).catch(() => setError(`The ${title.toLowerCase()} didn’t load. Check your connection, then reload this page.`))
  }
  const Tool = tool
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby={id}>
    <details className="tool-details" onToggle={event => { if (event.currentTarget.open) open() }}>
      <summary><h3 id={id}>{title}</h3></summary>
      {Tool ? <div><Tool key={toolKey} copy={copy} /></div> : error ? <p role="alert">{error}</p> : <p className="field-help" role="status">Loading…</p>}
    </details>
  </section>
}
