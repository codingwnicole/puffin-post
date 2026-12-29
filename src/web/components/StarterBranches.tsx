import { useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import { api, clearDraftLocal, restoreDraftLocal, saveDraftLocal, type TrackingOptions } from '../lib/api'
import BranchRow from './BranchRow'

export default function StarterBranches({ starterId,branches,options,reload,color }: { color?:string | null; starterId:string; branches:InboxBranch[]; options:TrackingOptions; reload:() => Promise<void> }) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false)
  const notesKey = `partner-notes:${starterId}`
  return <>
    <h2 className="starter-partners-heading">Writing partners ({branches.length})</h2>
    {branches.map(branch => <BranchRow key={`${branch.id}:${branch.status}:${branch.notes}:${branch.partnerId}`} branch={branch} options={options} onChange={reload} color={color} />)}
    <form className="tracking-form tracking-card" onSubmit={async event => {
      event.preventDefault(); const form = event.currentTarget, data = new FormData(form)
      setBusy(true); setError('')
      try { await api(`/starters/${starterId}/branches`,'POST',{ partnerId:data.get('partnerId') || null,notes:data.get('notes') }); clearDraftLocal(notesKey); form.reset(); await reload() }
      catch(e) { setError((e as Error).message) } finally { setBusy(false) }
    }}>
      <h3>Add a writing partner</h3>
      <label>Partner<select name="partnerId"><option value="">No partner yet</option>{options.partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Notes for this reply<textarea name="notes" maxLength={20000} defaultValue={restoreDraftLocal(notesKey) ?? ''} onChange={event => saveDraftLocal(notesKey, event.target.value)} /></label>
      <button disabled={busy}>Add partner</button>{error && <p role="alert">{error}</p>}
    </form>
  </>
}
