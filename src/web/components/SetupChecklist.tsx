import { useState } from 'react'
import { openOnboardingTour } from './OnboardingTour'

const KEY = 'rptb-setup-hidden'
export type SetupState = { tumblr: boolean; rp: boolean; character: boolean; blog: boolean; thread: boolean }

// First-time setup built from the person's own data: each step ticks itself when it is true, in any order.
// Resumable (nothing is stored but "hidden"), skippable, and separate from the feature tour.
// compact: once threads exist the queue comes first, so setup folds into one line.
export default function SetupChecklist({ state, compact = false }: { state: SetupState; compact?: boolean }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  const steps: [keyof SetupState, string, string, string][] = [
    ['tumblr', 'Connect Tumblr', '/api/tumblr/connect', 'Read-only: Thread Buddy never posts for you.'],
    ['rp', 'Add an RP', '#characters', 'An RP is the group, verse or fandom your characters write in.'],
    ['character', 'Add a character', '#characters?add=1', 'Name first; everything else can wait.'],
    ['blog', 'Give a character their blog', '#connections', 'Shared blog? Each character gets a tag.'],
    ['thread', 'Track your first thread', '#quick-add', 'Paste a Tumblr link, or describe a scene by hand.'],
  ]
  const done = steps.filter(([key]) => state[key]).length
  if (hidden || done === steps.length) return null
  const body = <>
    <ol>{steps.map(([key, label, href, help]) => <li key={key} data-done={state[key] || undefined}>{state[key] ? <span><span aria-hidden="true">✓ </span>{label}<span className="visually-hidden"> (done)</span></span> : <a href={href}>{label}</a>}<small>{help}</small></li>)}</ol>
    <div className="rd-setup-actions"><button type="button" className="text-button" onClick={openOnboardingTour}>Take the feature tour instead</button><button type="button" className="secondary-button" onClick={() => { setHidden(true); try { localStorage.setItem(KEY, '1') } catch { /* this browser only */ } }}>Hide setup</button></div>
  </>
  if (compact) return <details className="tracking-card rd-setup rd-setup-compact"><summary>Finish setting up · {done} of {steps.length} done</summary>{body}</details>
  return <section className="tracking-card rd-setup" aria-labelledby="setup-title">
    <div className="rd-setup-head"><div><h2 id="setup-title">Set up your desk</h2><p><span role="status">{done} of {steps.length} done.</span> Do them in any order; skip what you don't need.</p></div>
      <progress max={steps.length} value={done} aria-label="Setup progress" /></div>
    {body}
  </section>
}
