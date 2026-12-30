import { confirmAction } from '../lib/confirm'
import SpinWheel from '../components/SpinWheel'
import { useEffect, useRef, useState, type FormEvent, type CSSProperties } from 'react'
import type { ReplyDraft } from '../../db/repositories/reply-drafts'
import { api, clearDraftLocal, restoreDraftLocal, saveDraftLocal, type TrackingOptions, PARKING_LOT_CHANGED, staleGet } from '../lib/api'
import { isAway, type Away } from '../lib/away'
import StarterFields from '../components/StarterFields'
import { splitNames } from '../../shared/thread-title'

// One plain label per kind of notebook item, used on cards, the summary wheel and the add form.
const KIND_LABEL = { reply: 'Reply you owe', plotting: 'Plot or DM follow-up', starter_idea: 'Thread idea', note: 'Note' } as const
const KIND_SAVE_LABEL = { reply: 'Save reply', plotting: 'Save follow-up', starter_idea: 'Save thread idea', note: 'Save note' } as const

function DraftCard({ draft, options, reload, converted, selected, selectionHandled }: { draft: ReplyDraft; options: TrackingOptions; reload: () => Promise<void>; converted: () => void; selected?: number; selectionHandled: () => void }) {
  const cardRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [converting, setConverting] = useState(false)
  const [editing, setEditing] = useState(false)
  useEffect(() => { if (selected) { setEditing(true); setConverting(false) } }, [selected])
  useEffect(() => {
    if (selected && editing) {
      cardRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      titleRef.current?.focus({ preventScroll: true })
      selectionHandled()
    }
  }, [selected, editing, selectionHandled])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Unsent draft text survives a failed save or a page reload in sessionStorage.
  const [notes, setNotes] = useState(draft.notes)
  const [notesKey] = useState(`draft:${draft.id}`)

  useEffect(() => {
    const kept = restoreDraftLocal(notesKey)
    if (kept !== null && kept !== draft.notes) setNotes(kept)
  }, [draft.id])

  useEffect(() => {
    if (notes !== draft.notes) saveDraftLocal(notesKey, notes)
    else clearDraftLocal(notesKey)
  }, [notes, draft.notes, draft.id])

  async function update(patch: unknown) {
    setBusy(true); setError('')
    try {
      await api(`/reply-drafts/${draft.id}`, 'PATCH', patch)
      clearDraftLocal(notesKey)
      await reload(); setEditing(false)
    }
    catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }

  async function remove() {
    if (!await confirmAction(`Delete “${draft.title}”? It cannot be restored.`, 'Delete draft')) return
    setBusy(true); setError('')
    try { await api(`/reply-drafts/${draft.id}`, 'DELETE'); await reload() }
    catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }

  const overdue = Boolean(draft.reminderAt && new Date(draft.reminderAt).getTime() <= Date.now())
  const longNotes = draft.notes.length > 300

  return <article ref={cardRef} className="tracking-card" data-pick-id={draft.id}>
    <h3>{draft.title}</h3>
    <p className="field-help draft-kind">{KIND_LABEL[draft.purpose]}</p>
    {draft.characterIds.length > 0 && <p className="field-help">For: {draft.characterIds.map(id => options.characters.find(character => character.id === id)?.name).filter(Boolean).join(', ')}</p>}
    {draft.reminderAt && <p>{overdue ? 'Overdue: ' : 'Reminder: '}<time dateTime={draft.reminderAt}>{new Date(draft.reminderAt).toLocaleDateString()}</time></p>}
    <p className="preserve-lines">{longNotes ? `${draft.notes.slice(0, 300)}…` : draft.notes}</p>
    {draft.sourceUrl && <p><a className="draft-source" href={draft.sourceUrl} target="_blank" rel="noopener noreferrer">Open source</a></p>}
    <div className="actions">
      {(draft.purpose === 'reply' || draft.purpose === 'starter_idea') && <button disabled={busy} onClick={() => { setConverting(!converting); setEditing(false) }}>Make it a thread</button>}
      <button className="secondary-button" disabled={busy} onClick={() => { setEditing(!editing); setConverting(false) }}>Edit draft</button>
      <button className="secondary-button" disabled={busy} onClick={() => void update({ state: 'archived', notes })}>{draft.purpose === 'plotting' ? 'Mark wrapped' : 'Archive draft'}</button>
      <button className="danger-button" disabled={busy} onClick={() => void remove()}>Delete draft</button>
    </div>
    {editing && <form className="tracking-form" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); setNotes(String(data.get('notes') ?? '')); void update({ title: data.get('title'), notes: String(data.get('notes') ?? ''), purpose: data.get('purpose'), sourceUrl: data.get('sourceUrl') || null, reminderAt: data.get('reminder') ? new Date(`${data.get('reminder')}T00:00:00.000Z`).toISOString() : null }) }}>
      <label>Draft title<input ref={titleRef} name="title" required maxLength={300} defaultValue={draft.title} /></label>
      <label>What is this for?<select name="purpose" defaultValue={draft.purpose}>{(Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map(kind => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}</select></label>
      <label>Draft notes<textarea name="notes" disabled={busy} maxLength={20000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
      <label>Source URL<input type="url" name="sourceUrl" defaultValue={draft.sourceUrl ?? ''} /></label>
      <label>Reminder date<input type="date" name="reminder" defaultValue={draft.reminderAt?.slice(0, 10) ?? ''} /></label>
      <button disabled={busy}>Save draft</button>
    </form>}
    {converting && <form className="tracking-form" onSubmit={async event => { event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true); setError(''); try { await api(`/reply-drafts/${draft.id}/convert`, 'POST', { starter: { title: data.get('title'), characterId: data.get('characterId'), postUrl: data.get('postUrl'), groupId: data.get('groupId') || null }, branch: { notes: data.get('notes'), partnerId: data.get('partnerId') || null, ...(data.has('partnerMuses') ? { partnerMuses: splitNames(String(data.get('partnerMuses'))) } : {}) } }); await reload(); converted() } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) } }}>
      <p>Already posted this on Tumblr? Turn it into a tracked thread. This cannot be undone.</p>
      <StarterFields options={options} title={draft.title} characterId={draft.characterId ?? ''} />
      <label>Partner<select name="partnerId" defaultValue={draft.partnerId ?? ''}><option value="">No partner</option>{options.partners.map(partner => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></label>
      <label>Notes for this reply<textarea name="notes" maxLength={20000} defaultValue={draft.notes} /></label>
      <button disabled={busy}>Create thread</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </article>
}

function FollowUpSummary({ drafts, away, onChoose }: { away: boolean; drafts: ReplyDraft[]; onChoose: (id: string) => void }) {
  const followUps = drafts.filter(draft => draft.purpose === 'plotting')
  const now = Date.now()
  const due = followUps.filter(draft => draft.reminderAt && new Date(draft.reminderAt).getTime() <= now).length
  const later = followUps.filter(draft => draft.reminderAt && new Date(draft.reminderAt).getTime() > now).length
  const undated = followUps.length - due - later
  const total = Math.max(followUps.length, 1)
  const dueEnd = Math.round(due / total * 100), laterEnd = dueEnd + Math.round(later / total * 100)
  // Every open item goes on the wheel; the action is always "Open", so the label matches what happens.
  const openItems = drafts.filter(draft => draft.state === 'open').map(draft => ({ id: draft.id, label: draft.title, context: KIND_LABEL[draft.purpose], actionLabel: 'Open' }))
  const headline = !followUps.length ? 'No follow-ups waiting' : due && !away ? `${due} follow-up${due === 1 ? '' : 's'} due now` : 'No follow-ups due now'
  return <section className="plotting-pulse tracking-card summary-card" aria-label="Follow-up summary">
    <div className="plotting-donut" style={{ '--due': `${dueEnd}%`, '--later': `${laterEnd}%` } as CSSProperties}><strong aria-hidden="true">{followUps.length}</strong></div>
    <div>
      <h2>{headline}</h2>
      <p>{later} scheduled for later, {undated} with no date. When a conversation is settled, mark it wrapped to remove it from this list.</p>
      <SpinWheel title="Pick something from the Notebook" items={openItems} empty="Nothing to pick from right now." onChoose={item => onChoose(item.id)} />
    </div>
  </section>
}

export default function ReplyParkingLotPage() {
  const [drafts, setDrafts] = useState<ReplyDraft[]>([])
  const [away, setAway] = useState(false)
  useEffect(() => { let active = true; staleGet<Away | null>('/away').then(next => { if (active) setAway(isAway(next)) }).catch(() => {}); return () => { active = false } }, [])
  const [selection, setSelection] = useState<{ id: string; revision: number } | null>(null)
  const [options, setOptions] = useState<TrackingOptions>({ characters: [], partners: [] })
  const [overdue, setOverdue] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [newPurpose, setNewPurpose] = useState<keyof typeof KIND_LABEL>('reply')
  async function reload() { setDrafts(await api(`/reply-drafts${overdue ? '?overdue=true' : ''}`)) }

  useEffect(() => {
    let active = true
    Promise.all([api<ReplyDraft[]>(`/reply-drafts${overdue ? '?overdue=true' : ''}`), api<TrackingOptions>('/starters/options')]).then(([nextDrafts, nextOptions]) => { if (active) { setDrafts(nextDrafts); setOptions(nextOptions); setError('') } }).catch(problem => { if (active) setError(problem.message) })
    // The desk rail and the mobile sheet save notes while this page is open.
    const refresh = () => { void api<ReplyDraft[]>(`/reply-drafts${overdue ? '?overdue=true' : ''}`).then(next => { if (active) setDrafts(next) }).catch(problem => { if (active) setError(problem.message) }) }
    window.addEventListener(PARKING_LOT_CHANGED, refresh)
    return () => { active = false; window.removeEventListener(PARKING_LOT_CHANGED, refresh) }
  }, [overdue])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form)
    setBusy(true); setError(''); setMessage('')
    try {
      let partnerId = data.get('partnerId') || null
      const typed = String(data.get('partnerText') || '').trim()
      if (typed && !partnerId) {
        const blog = typed.includes('.') ? typed : `${typed}.tumblr.com`
        partnerId = (await api<{ id: string }>('/partners', 'POST', { blogIdentifier: blog, displayLabel: typed })).id
      }
      const characterIds = data.getAll('characterIds').filter((value): value is string => typeof value === 'string' && Boolean(value))
      await api('/reply-drafts', 'POST', { title: data.get('title'), notes: data.get('notes'), purpose: data.get('purpose'), characterId: characterIds[0] || null, characterIds, partnerId, sourceUrl: data.get('sourceUrl') || null, reminderAt: data.get('reminder') ? new Date(`${data.get('reminder')}T00:00:00.000Z`).toISOString() : null })
      clearDraftLocal('park:new')
      form.reset(); setNewPurpose('reply'); await reload()
      setMessage('Saved to your Notebook.')
    } catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }

  const addRef = useRef<HTMLDetailsElement>(null), titleRef = useRef<HTMLInputElement>(null)
  const followUps = drafts.filter(draft => draft.purpose === 'plotting')
  const others = drafts.filter(draft => draft.purpose !== 'plotting')
  const onChoose = (id: string) => setSelection(current => ({ id, revision: (current?.revision ?? 0) + 1 }))
  const cardProps = { options, reload, selectionHandled: () => setSelection(null), converted: () => setMessage('Reply converted. Find its thread on your Home page.') }

  return <section aria-labelledby="parking-title">
    <h1 className="page-heading" id="parking-title">Notebook</h1>
    <p className="page-description">Reminders to reply, drafts, and notes, all in one place. Add a reminder date and the item shows as overdue here once that day passes.</p>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <label className="lane-filter">Show<select value={overdue ? 'overdue' : 'all'} onChange={event => setOverdue(event.target.value === 'overdue')}><option value="all">Everything open</option><option value="overdue">Overdue only</option></select></label>
    <FollowUpSummary away={away} drafts={drafts} onChoose={onChoose} />
    {followUps.length > 0 && <section className="parking-lane" aria-labelledby="followups-lane"><h2 id="followups-lane">Follow-ups</h2>{followUps.map(draft => <DraftCard {...cardProps} key={`${draft.id}:${draft.updatedAt}`} draft={draft} selected={selection?.id === draft.id ? selection.revision : undefined} />)}</section>}
    {others.length > 0 && <section className="parking-lane" aria-labelledby="writing-lane"><h2 id="writing-lane">Replies, drafts and notes</h2>{others.map(draft => <DraftCard {...cardProps} key={`${draft.id}:${draft.updatedAt}`} draft={draft} selected={selection?.id === draft.id ? selection.revision : undefined} />)}</section>}
    {!drafts.length && overdue && <div className="empty-state"><h2>Nothing is overdue</h2><p>Items show here once their reminder date passes.</p><button type="button" className="secondary-button" onClick={() => setOverdue(false)}>Show everything</button></div>}
    {!drafts.length && !overdue && <div className="empty-state"><h2>Nothing in your Notebook yet</h2><p>It holds what isn't a tracked thread yet: a half-written reply, a follow-up, a note.</p><button type="button" onClick={() => { const add = addRef.current; if (!add) return; add.open = true; titleRef.current?.focus() }}>Add your first note</button></div>}
    <details ref={addRef} className="tracking-card parking-add">
      <summary><span><strong>Save something for later</strong></span><span aria-hidden="true">+</span></summary>
      <form className="tracking-form" onSubmit={save}>
        <label>Draft title<input ref={titleRef} name="title" required maxLength={300} /></label>
        <label>What is this for?<select name="purpose" value={newPurpose} onChange={event => setNewPurpose(event.target.value as keyof typeof KIND_LABEL)}>{(Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map(kind => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}</select></label>
        <label>Draft notes<textarea name="notes" maxLength={20000} defaultValue={restoreDraftLocal('park:new') ?? ''} onChange={event => saveDraftLocal('park:new', event.target.value)} /></label>
        <label>Characters (optional)<select name="characterIds" multiple size={Math.min(5, Math.max(2, options.characters.length))}>{options.characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select><span className="field-help">Choose more than one for a shared plot or multi-character thread.</span></label>
        <label>Partner (optional)<select name="partnerId"><option value="">Choose later</option>{options.partners.map(partner => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></label>
        <label>Or type a new partner<input name="partnerText" maxLength={200} /><span className="field-help">Their name or Tumblr blog.</span></label>
        <label>Source URL<input type="url" name="sourceUrl" maxLength={2000} /></label>
        <label>Reminder date (optional)<input type="date" name="reminder" /><span className="field-help">Shows as overdue here once the day passes.</span></label>
        <div className="actions"><button disabled={busy}>{KIND_SAVE_LABEL[newPurpose]}</button><button type="button" className="secondary-button" onClick={() => { if (addRef.current) addRef.current.open = false }}>Cancel</button></div>
      </form>
    </details>
  </section>
}
