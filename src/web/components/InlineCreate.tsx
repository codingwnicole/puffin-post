import { useState } from 'react'

/** "New …" beside a picker: one name field that opens in place, so making an RP or character never leaves the form it
 * was needed in. Not a nested <form> (it lives inside one), so Enter is handled here and must not submit the parent. */
export default function InlineCreate({ label, field, onCreate }: { label: string; field: string; onCreate: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function create() {
    if (!name.trim() || busy) return
    setBusy(true); setError('')
    try { await onCreate(name.trim()); setName(''); setOpen(false) } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  if (!open) return <button type="button" className="text-button rd-inline-open" onClick={() => setOpen(true)}>{label}</button>
  return <div className="rd-inline-create">
    <label>{field}<input value={name} maxLength={120} autoFocus onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void create() } }} /></label>
    <button type="button" className="secondary-button" disabled={busy || !name.trim()} onClick={() => void create()}>{busy ? 'Adding…' : 'Add'}</button>
    <button type="button" className="text-button" disabled={busy} onClick={() => { setOpen(false); setName(''); setError('') }}>Cancel</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
