import { useRef, useState } from 'react'
import { api } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { useNativeDialog } from '../lib/dialog'

export type FilterTag = { id: string; displayLabel: string; inFilter: 0 | 1 }

export default function TagChooser({ tags, onSaved, onClose }: { tags: FilterTag[]; onSaved: (ids: string[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useNativeDialog(ref)
  const [chosen, setChosen] = useState(() => new Set(tags.filter(tag => tag.inFilter).map(tag => tag.id)))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const dirty = tags.some(tag => Boolean(tag.inFilter) !== chosen.has(tag.id))
  async function close() { if (busy) return; if (dirty && !await confirmAction('Close without saving your tag choice?', 'Discard changes')) return; onClose() }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await api('/tags/filter', 'PUT', { ids: [...chosen] }); onSaved([...chosen]) }
    catch (problem) { setError((problem as Error).message); setBusy(false) }
  }
  const toggle = (id: string) => setChosen(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next })
  return <dialog ref={ref} className="modal-overlay rd-dialog" aria-labelledby="tag-chooser-title" onCancel={event => { event.preventDefault(); void close() }}>
    <form className="modal-card rd-dialog-card" onSubmit={save}>
      <div className="rd-dialog-heading"><div><h2 id="tag-chooser-title">Choose tags</h2><p>Ticked tags appear in the Tag filter. Unticked tags stay on their threads.</p></div></div>
      <div className="rd-tag-list">{tags.map(tag => <label key={tag.id} className="rd-check"><input type="checkbox" checked={chosen.has(tag.id)} onChange={() => toggle(tag.id)} />{tag.displayLabel}</label>)}</div>
      <button type="button" className="text-button" onClick={() => setChosen(new Set())}>Clear all</button>
      {error && <p role="alert">{error}</p>}
      <div className="rd-dialog-actions"><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save tags'}</button><button type="button" className="secondary-button" disabled={busy} onClick={() => void close()}>Cancel</button></div>
    </form>
  </dialog>
}
