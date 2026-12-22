import { useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import AddCharacterDialog from './AddCharacterDialog'
import AssignBlogForm, { type Connection } from './AssignBlogForm'
import InlineCreate from './InlineCreate'
import { openOnboardingTour } from './OnboardingTour'

const KEY = 'rptb-setup-hidden'
// Set when Tumblr is connected from here, so the round trip through Tumblr ends back on this list. Read once.
const RETURN_KEY = 'rptb-connect-return'
const rememberReturn = () => { try { sessionStorage.setItem(RETURN_KEY, '1') } catch { /* they land on Connected accounts instead */ } }
export function takeConnectReturn() { try { const set = sessionStorage.getItem(RETURN_KEY) === '1'; sessionStorage.removeItem(RETURN_KEY); return set } catch { return false } }

// First-time setup built from the person's own data: each step ticks itself when it is true, in any order, and opens
// right here. Resumable (nothing is stored but "hidden"), skippable, and separate from the feature tour.
// compact: once threads exist the queue comes first, so setup folds into one line.
export default function SetupChecklist({ connections, cast, hasRp, hasThread, onChanged, compact = false }: { connections: Connection[]; cast: { id: string; name: string; color: string | null }[]; hasRp: boolean; hasThread: boolean; onChanged: () => void; compact?: boolean }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  const [open, setOpen] = useState<'character' | 'blog' | null>(null), [problem, setProblem] = useState('')
  const tumblr = connections.some(connection => connection.status === 'active' && connection.blogs.length > 0), character = cast.length > 0
  const steps: { label: string; done: boolean; help: string; action: ReactNode }[] = [
    { label: 'Connect Tumblr', done: tumblr, help: 'Read-only: Thread Buddy never posts for you. Not on Tumblr? Skip it.', action: <a href="/api/tumblr/connect" onClick={rememberReturn}>Connect Tumblr</a> },
    { label: 'Add an RP', done: hasRp, help: 'An RP is the group, verse or fandom your characters write in.', action: <InlineCreate label="Add an RP" field="RP name" onCreate={async name => { await api('/rp-groups', 'POST', { name }); onChanged() }} /> },
    { label: 'Add a character', done: character, help: 'Only a name is needed. RP, blog and look can wait.', action: <button type="button" className="text-button" onClick={() => setOpen('character')}>Add a character</button> },
    { label: 'Give a character their blog', done: connections.some(connection => connection.assignments.length > 0), help: !character ? 'Add a character first.' : !tumblr ? 'Connect Tumblr first.' : 'So new posts there count as theirs. Several characters can share one blog.', action: <button type="button" className="text-button" disabled={!character || !tumblr} aria-expanded={open === 'blog'} onClick={() => setOpen(open === 'blog' ? null : 'blog')}>Give a character their blog</button> },
    { label: 'Add your first thread', done: hasThread, help: 'Paste a Tumblr link, or fill it in by hand.', action: <a href="#quick-add">Add your first thread</a> },
  ]
  const done = steps.filter(step => step.done).length
  // Stays mounted while a dialog it opened is still up, even if that dialog finished the last step.
  if (hidden || (done === steps.length && !open)) return null
  const body = <>
    <ol>{steps.map(step => <li key={step.label} data-done={step.done || undefined}>{step.done ? <span><span aria-hidden="true">✓ </span>{step.label}<span className="visually-hidden"> (done)</span></span> : step.action}<small>{step.help}</small></li>)}</ol>
    {open === 'blog' && <div className="rd-setup-panel"><AssignBlogForm connections={connections} characters={cast} onAssigned={async () => { setOpen(null); onChanged() }} /></div>}
    {problem && <p role="alert">{problem}</p>}
    <div className="rd-setup-actions"><button type="button" className="text-button" onClick={openOnboardingTour}>Take the feature tour</button><small>The tour shows you around with examples. It adds nothing to your account.</small><button type="button" className="secondary-button" onClick={() => { setHidden(true); try { localStorage.setItem(KEY, '1') } catch { /* this browser only */ } }}>Hide setup</button></div>
    {open === 'character' && <AddCharacterDialog cast={cast} onClose={() => setOpen(null)} onCreated={(_id, issue) => { setOpen(null); setProblem(issue); onChanged() }} />}
  </>
  if (compact) return <details className="tracking-card rd-setup rd-setup-compact"><summary>Finish setting up <span>{done} of {steps.length} done</span></summary>{body}</details>
  return <section className="tracking-card rd-setup" aria-labelledby="setup-title">
    <div className="rd-setup-head"><div><h2 id="setup-title">Set up your desk</h2><p><span role="status">{done} of {steps.length} done.</span> Do them in any order; skip what you don't need.</p></div>
      <progress max={steps.length} value={done} aria-label="Setup progress" /></div>
    {body}
  </section>
}
