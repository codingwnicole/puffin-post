import { useState } from 'react'
import { api } from '../lib/api'
import { splitNames, spokenTitle } from '../../shared/thread-title'

/** A thread title. Screen readers get "Name and Name", because many read × as "times" or skip it. */
export default function ThreadTitle({ title }: { title: string }) {
  const spoken = spokenTitle(title)
  return spoken === title ? <>{title}</> : <><span aria-hidden="true">{title}</span><span className="visually-hidden">{spoken}</span></>
}

/** Asks who a partner plays in one thread: one tap when there are names to offer, a small field otherwise. */
export function NameTheirCharacter({ branchId, partner, ideas = [], onSaved }: { branchId: string; partner: string; ideas?: string[]; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [typed, setTyped] = useState('')
  async function save(partnerMuses: string[]) {
    if (busy) return
    if (!partnerMuses.length) return setError('Type a name first.')
    setBusy(true); setError('')
    try { await api(`/branches/${branchId}`, 'PATCH', { partnerMuses }); await onSaved() }
    catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  return <div className="rd-name-ask">
    {ideas.length > 0 && <div role="group" aria-label={`Who does ${partner} play here?`}><span aria-hidden="true">Who does {partner} play here?</span>{ideas.map(name => <button key={name} type="button" className="secondary-button" disabled={busy} onClick={() => void save([name])}>{name}</button>)}</div>}
    <details><summary>{ideas.length ? 'Someone else' : 'Name their character'}</summary>
      <form className="rd-inline-create" onSubmit={event => { event.preventDefault(); void save(splitNames(typed)) }}>
        <label>{partner}'s character<input value={typed} maxLength={500} onChange={event => { setTyped(event.target.value); setError('') }} /></label>
        <button className="secondary-button" disabled={busy}>{busy ? 'Saving…' : 'Save name'}</button>
      </form></details>
    {error && <p role="alert">{error}</p>}
  </div>
}
