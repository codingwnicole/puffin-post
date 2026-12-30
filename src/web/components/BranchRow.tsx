import { useEffect, useRef, useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import { REPLY_STATUSES, type ReplyStatus } from '../../shared/domain'
import { api, clearDraftLocal, restoreDraftJson, saveFormDraft, type TrackingOptions } from '../lib/api'
import InitialsAvatar from './InitialsAvatar'
import Icon from './Icon'
import { useNativeDialog } from '../lib/dialog'
import { toast, undoStarterArchive } from '../lib/toast'
import { cardTilt, runSceneMove, useSceneMoving } from '../lib/motion'
import { tumblrThreadHref } from '../lib/tumblr-links'
import { tripOf, waitingDays } from '../lib/away'
import StorySoFar, { StoryLine } from './StorySoFar'
import ThreadRecap from './ThreadRecap'
import ThreadTitle, { NameTheirCharacter } from './ThreadTitle'
import { spokenTitle, splitNames } from '../../shared/thread-title'

// 'queued' is the stored value; people read "On hold", because a queued post means something else on Tumblr.
export const statusLabel = (status: string) => status === 'queued' ? 'On hold' : status.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase())
// Turn status is told apart by icon, label and shape (filled vs outlined), never colour alone.
// Your turn = a reply owed (speech bubble); their turn = waiting (alarm clock). The old slanted pencil read as an "i" at chip size.
const TURN_ICONS = { your_turn: 'chat', their_turn: 'their-turn' } as const
export function TurnBadge({ status, pop = false }: { status: string; pop?: boolean }) {
  const icon = TURN_ICONS[status as keyof typeof TURN_ICONS]
  return <span className={`status-badge turn-badge turn-${status}${pop ? ' turn-pop' : ''}`}>{icon && <Icon name={icon} />}{statusLabel(status)}</span>
}
const cleanPartner = (value: string) => value.replace(/\.tumblr\.com$/i, '').replace(/^@/, '')

export const STALE_DAYS = 14

// showAvatar=false inside a character stack, whose header already shows the character. color: the character's own colour, if they picked one.
export default function BranchRow({ branch, options, onChange, showAvatar = true, color = null, index }: { index?: number; branch: InboxBranch; options: TrackingOptions; onChange: () => Promise<void>; showAvatar?: boolean; color?: string | null }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saveState, setSaveState] = useState<'saved'|'unsaved'|'saving'|'error'>('saved')
  const [expanded, setExpanded] = useState(false)
  const [addingLabel, setAddingLabel] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const premiseRef = useRef<HTMLTextAreaElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useNativeDialog(dialogRef, expanded)
  // React removes the dialog on close, which skips the browser's own focus return; send focus back to the card.
  const wasExpanded = useRef(false)
  useEffect(() => { if (wasExpanded.current && !expanded) triggerRef.current?.focus(); wasExpanded.current = expanded }, [expanded])
  const [tags, setTags] = useState<{ id: string; displayLabel: string }[]>([])
  // Optimistic status flip for reversible turns only; the badge and the select
  // both read this, so the change is visible immediately and rolls back on error.
  const [statusOverride, setStatusOverride] = useState<string | null>(null)
  const sceneMoving = useSceneMoving()
  const status = statusOverride ?? branch.status
  // Text the drawer's autosave has not stored yet: kept through a failed save, a closed drawer or a reload.
  const draftKey = `branch:${branch.id}`
  const kept = expanded ? restoreDraftJson<Record<'description' | 'userRecap' | 'notes', string>>(draftKey) : null
  const toggleExpanded = () => setExpanded(current => !current)
  useEffect(() => {
    if (!expanded || !premiseRef.current) return
    const field = premiseRef.current
    field.style.height = 'auto'
    field.style.height = Math.min(field.scrollHeight, 360) + 'px'
  }, [expanded, branch.description])
  // Pop once when a thread becomes your turn while on screen (not on every page load).
  const previousStatus = useRef(status)
  const pop = previousStatus.current !== status && status === 'your_turn'
  useEffect(() => { previousStatus.current = status }, [status])
  const loadTags = () => api<{ id: string; displayLabel: string }[]>(`/tags/starters/${branch.starterId}`).then(setTags).catch(() => {})
  // Labels show only in the drawer: loading them per card cost one request for every thread on the page.
  useEffect(() => { if (expanded) void loadTags() }, [branch.starterId, expanded])

  async function setTurn(next: ReplyStatus) {
    if (next === branch.status || next === 'archived') return
    setError('')
    setStatusOverride(next)
    try {
      const previous = branch.status
      await api(`/branches/${branch.id}`, 'PATCH', { status: next })
      await runSceneMove(onChange) // the card glides to its new section
      setStatusOverride(null) // server data is the source of truth again
      // The card moves to its new section on reload, so say where it went and offer the way back.
      const name = displayTitle.length > 40 ? `${displayTitle.slice(0, 39)}…` : displayTitle
      toast(next === 'your_turn' ? `${name} is your turn again.` : `${name} moved to waiting.`,
        async () => { await api(`/branches/${branch.id}`, 'PATCH', { status: previous }); await runSceneMove(onChange) })
    } catch (problem) {
      setStatusOverride(null) // roll back to the confirmed status
      setError((problem as Error).message)
    }
  }

  // The last typed partner that was looked up or created. Kept so a retry, or closing right after the blur save,
  // reuses it instead of creating the same partner twice.
  const typedPartner = useRef<{ name: string; id: Promise<string> } | null>(null)
  function partnerIdFor(name: string) {
    const key = cleanPartner(name).toLowerCase()
    if (typedPartner.current?.name === key) return typedPartner.current.id
    const id = api<{ id: string; displayLabel: string }[]>('/partners').then(async partners =>
      partners.find(partner => cleanPartner(partner.displayLabel).toLowerCase() === key)?.id
      // manual:… is how the add form stores a partner known only by name, so no blog is guessed.
      ?? (await api<{ id: string }>('/partners', 'POST', { blogIdentifier: `manual:${crypto.randomUUID()}`, displayLabel: name })).id)
    typedPartner.current = { name: key, id }
    id.catch(() => { typedPartner.current = null })
    return id
  }
  // Autosave runs on every blur; only write (and reload the inbox) when a field actually changed.
  const savedSnapshot = useRef<string | null>(null)
  const snapshot = (form: HTMLFormElement) => new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString()
  async function save(form: HTMLFormElement) {
    const current = snapshot(form)
    if (current === savedSnapshot.current && !restoreDraftJson(draftKey)) { setSaveState('saved'); return }
    const data = new FormData(form)
    setBusy(true)
    setError('')
    setSaveState('saving')
    try {
      const partnerMuses=splitNames(String(data.get('partnerMuses')??''))
      const branchPatch:Record<string,unknown>={}
      const statusValue=String(data.get('status')??'')
      const partnerName=String(data.get('partnerName')??'').trim()
      const notesValue=String(data.get('notes')??'')
      const nextCheckValue=data.get('nextCheckAt')?new Date(`${data.get('nextCheckAt')}T09:00:00.000Z`).toISOString():null
      if(data.has('status')&&statusValue!==branch.status)branchPatch.status=statusValue
      if(partnerName!==(branch.partnerLabel??''))branchPatch.partnerId=partnerName?await partnerIdFor(partnerName):null
      if(notesValue!==branch.notes)branchPatch.notes=notesValue
      if((nextCheckValue?.slice(0,10)??null)!==(branch.nextCheckAt?.slice(0,10)??null))branchPatch.nextCheckAt=nextCheckValue
      if(partnerMuses.join(', ') !== (branch.partnerMuses??[]).join(', ')) branchPatch.partnerMuses=partnerMuses
      if(String(data.get('userRecap')??'') !== (branch.userRecap??'')) branchPatch.userRecap=data.get('userRecap')
      const requests:(()=>Promise<unknown>)[]=[]
      if(Object.keys(branchPatch).length)requests.push(()=>api(`/branches/${branch.id}`, 'PATCH', branchPatch))
      const starterPatch:Record<string,unknown>={},title=String(data.get('title')??'').trim(),description=String(data.get('description')??''),label=String(data.get('label')??branch.titleLabel??'').trim()
      if(title&&title!==branch.title)starterPatch.title=title
      if(description!==(branch.description??''))starterPatch.description=description
      if(label!==(branch.titleLabel??''))starterPatch.label=label
      if(Object.keys(starterPatch).length)requests.push(()=>api(`/starters/${branch.starterId}`, 'PATCH', starterPatch))
      if(!title)requests.push(()=>api('/starters/titles', 'POST', { apply:[branch.starterId] })) // a cleared title goes back to the names
      if(!requests.length){clearDraftLocal(draftKey);savedSnapshot.current=current;setSaveState('saved');return}
      for(const send of requests)await send() // in turn: each one can change the title, and the last must see the others
      savedSnapshot.current = current
      if (snapshot(form) === current) clearDraftLocal(draftKey) // typed more meanwhile: the next blur saves that
      setSaveState('saved')
      try { await onChange() } catch (problem) { setError((problem as Error).message) }
    } catch (problem) { setError((problem as Error).message);setSaveState('error') } finally { setBusy(false) }
  }

  // Closing saves first: the form autosaves on blur, and closing the drawer would otherwise skip that blur.
  function closeDetails() {
    if (formRef.current) void save(formRef.current)
    setAddingLabel(false); setConfirmDelete(false); setExpanded(false)
  }
  async function addLabel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const label = String(new FormData(event.currentTarget).get('label') ?? '').trim()
    if (!label) return
    try { const tag = await api<{ id: string }>('/tags', 'POST', { label }); await api(`/tags/${tag.id}/starters/${branch.starterId}`, 'POST'); await loadTags(); setAddingLabel(false) }
    catch (problem) { setError((problem as Error).message) }
  }
  async function titleChoice(choice: 'apply' | 'keep') {
    try { setBusy(true); setError(''); await api('/starters/titles', 'POST', { [choice]: [branch.starterId] }); await onChange() }
    catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  async function deleteThread() {
    try { setBusy(true); await api(`/starters/${branch.starterId}`, 'DELETE'); setExpanded(false); await onChange() }
    catch (problem) { setError((problem as Error).message) } finally { setBusy(false); setConfirmDelete(false) }
  }

  const isManual = branch.rootBlogId === 'manual'
  const archived = branch.starterArchived === 1 || Boolean(branch.archivedAt) || branch.status === 'archived'
  // The latest reply lives on whoever posted it; pairing its id with the starter's blog linked to a post that doesn't exist.
  // Built only where the link renders (non-manual scenes), like the old inline expression.
  const tumblrHref = () => tumblrThreadHref(branch) ?? undefined
  const partner = branch.partnerLabel ? cleanPartner(branch.partnerLabel) : 'writing partner'
  const customTitle = /^(Tumblr thread|Untitled scene)$/i.test(branch.title) ? '' : branch.title
  const muses = branch.partnerMuses ?? []
  // The card leads with who is writing with whom; the partner blog and the user's own label sit underneath.
  // A title made from names already says who is writing with whom. A title of the writer's own sits under the pairing.
  const isAuto = branch.titleAuto === 1, isBlog = Boolean(branch.partnerBlog && !branch.partnerBlog.startsWith('manual:')), handle = isBlog || !isAuto ? `@${partner}` : partner
  const pairing = [branch.characterName, ...(muses.length ? muses : [isBlog ? handle : partner])].join(' × ')
  const lead = isAuto ? branch.title : pairing, displayTitle = customTitle || pairing
  const secondary = [isAuto ? (branch.partnerLabel && !lead.includes(partner) ? handle : '') : muses.length ? handle : '', isAuto ? '' : customTitle].filter(Boolean)
  const unnamed = isAuto && !archived && !muses.length && (lead.includes(`@${partner}`) || lead.includes('× ?') || lead.includes('& ?'))
  const titleOffer = !archived && branch.titleOffer ? <div className="rd-name-ask"><span>The characters changed. Use <strong><ThreadTitle title={branch.titleOffer} /></strong> as the title?</span><button type="button" className="secondary-button" disabled={busy} onClick={() => void titleChoice('apply')}>Update title</button><button type="button" className="text-button" disabled={busy} onClick={() => void titleChoice('keep')}>Keep mine</button></div> : null
  // ponytail: the excerpt Tumblr refresh already stored; no placeholder sentence when there is nothing to show.
  const excerpt = branch.latestReplyExcerpt || branch.description
  const displayedStatus = archived ? 'archived' : status
  // How long a reply has been owed leaves out days away; when something was posted is a date, so it doesn't.
  const since = branch.lastActivityAt ?? branch.createdAt
  const posted = archived ? null : waitingDays(since, null)
  const days = status === 'your_turn' && !archived ? waitingDays(since, tripOf(branch)) : posted
  const stale = status === 'your_turn' && days !== null && days >= STALE_DAYS
  const tumblr = isManual ? null : tumblrHref()
  const turnButtons = (extraClass = '') => status === 'your_turn'
    ? <button type="button" className={`secondary-button turn-action${extraClass}`} disabled={busy || statusOverride !== null} onClick={() => void setTurn('their_turn')}>I replied</button>
    : status === 'their_turn'
      ? <button type="button" className={`secondary-button turn-action${extraClass}`} disabled={busy || statusOverride !== null} onClick={() => void setTurn('your_turn')}>Their reply came in</button>
      : <><button type="button" className={`secondary-button turn-action${extraClass}`} disabled={busy || statusOverride !== null} onClick={() => void setTurn('your_turn')}>Your turn</button><button type="button" className={`secondary-button turn-action${extraClass}`} disabled={busy || statusOverride !== null} onClick={() => void setTurn('their_turn')}>Their turn</button></>

  return <article data-pick-id={branch.id} {...(status === 'your_turn' && !archived && !expanded ? cardTilt : {})} className={`tracking-card branch-card status-${displayedStatus}${expanded ? ' is-expanded' : ''}`} style={{ ...(color ? { '--cc': color } : {}), ...(index === undefined ? {} : { '--i': index }), ...(sceneMoving ? { viewTransitionName: `scene-${branch.id}`, viewTransitionClass: 'scene' } : {}) } as React.CSSProperties}>
    <div className="branch-heading">{showAvatar && <InitialsAvatar name={branch.characterName} color={color ?? undefined} imageUrl={branch.iconObjectKey ? `/api/characters/${branch.characterId}/icon?v=${encodeURIComponent(branch.iconObjectKey)}` : null}/>}<span className="branch-title"><strong><ThreadTitle title={lead} /></strong>{secondary.length > 0 && <span className="branch-meta">{secondary.map((part, index) => <span key={part}>{index ? ' · ' : ''}<span>{part}</span></span>)}</span>}</span>{days !== null && <span className="rd-wait" data-stale={stale || undefined}><Icon name="their-turn" /><span className="visually-hidden">{status === 'your_turn' ? 'You have owed this for' : 'Last post'} </span>{days === 0 ? 'today' : `${days}d`}{stale && <span> · long wait</span>}</span>}{archived ? <span className="status-badge turn-badge turn-archived">{branch.starterFinishedAt ? 'Finished thread' : branch.starterArchived === 1 ? 'Archived thread' : 'Archived reply'}</span> : <TurnBadge key={displayedStatus} status={displayedStatus} pop={pop}/>}</div>
    {titleOffer}{unnamed && <NameTheirCharacter branchId={branch.id} partner={branch.partnerId ? handle : 'your partner'} ideas={branch.nameIdeas} onSaved={onChange} />}
    <StoryLine branch={branch} />
    {excerpt && <p className="rd-excerpt">{excerpt}</p>}
    {/* One clear action per state: "Write reply" on owed scenes, "Their reply came in" on waiting ones. Queued scenes
        have no current turn yet, so both choices show. The scene drawer's Status field still sets any state. */}
    <div className="branch-turn-actions">{!archived && status === 'your_turn' && <a className="button turn-action" href={`#write/${branch.id}`}>{branch.hasDraft ? 'Continue reply' : 'Write reply'}</a>}{!archived && turnButtons()}{tumblr && <a className="button secondary-button" href={tumblr} target="_blank" rel="noopener noreferrer">Open on Tumblr</a>}<button ref={triggerRef} type="button" className="text-button scene-card-trigger" aria-label={`${expanded ? 'Hide' : 'Show'} thread details: ${spokenTitle(displayTitle)}, ${archived ? 'archived' : statusLabel(displayedStatus)}`} aria-expanded={expanded} aria-controls={`scene-details-${branch.id}`} onClick={toggleExpanded}><span className="scene-card-hint">Details</span></button></div>
    {expanded && <dialog ref={dialogRef} className="scene-drawer" aria-labelledby={`scene-title-${branch.id}`} onCancel={event => { event.preventDefault(); closeDetails() }} onClick={event => { if (event.target === event.currentTarget) closeDetails() }}><div className="scene-card-expanded" id={`scene-details-${branch.id}`}>
      <header className="scene-drawer-head"><div>{(!isAuto || secondary[0]) && <span className="branch-meta">{isAuto ? secondary[0] : <ThreadTitle title={pairing} />}</span>}<h2 id={`scene-title-${branch.id}`}><ThreadTitle title={displayTitle} /></h2></div><button type="button" className="secondary-button scene-drawer-close" onClick={closeDetails}>Close</button></header>
      <div className="branch-details">
        {isManual ? <span className="manual-scene">Added by hand</span> : <><a className="open-tumblr button" href={tumblrHref()} target="_blank" rel="noopener noreferrer">Open on Tumblr</a><button type="button" className="secondary-button" disabled={busy} onClick={async () => { try { setBusy(true); setError(''); await api(`/starters/${branch.starterId}/reparse`, 'POST'); await onChange() } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) } }}>Refresh names</button></>}
        {branch.lastActivityAt && <span>Updated <time dateTime={branch.lastActivityAt}>{new Date(branch.lastActivityAt).toLocaleString()}</time></span>}
        {isManual && branch.latestReplyExcerpt && <p className="preserve-lines branch-excerpt">{branch.latestReplyExcerpt}</p>}
        {(branch.partnerMuses??[]).length>0&&<span className="branch-muses">Partner character{branch.partnerMuses!.length===1?'':'s'}: {branch.partnerMuses!.join(', ')}</span>}
        {!isManual && <a className="button secondary-button" href={`#read/${branch.id}`} onClick={closeDetails}>Read it through</a>}
        <a className="button secondary-button" href={`#starter/${branch.starterId}`}>Thread details &amp; archive settings</a>
        {branch.partnerId && branch.partnerLabel && <a className="button secondary-button" href={`#partner/${branch.partnerId}`} onClick={closeDetails}>Everything with @{partner}</a>}
      </div>
      <div className="thread-tags">{tags.map(tag => <span key={tag.id}>{tag.displayLabel}<button type="button" className="rd-tip" aria-label={`Remove ${tag.displayLabel}`} onClick={() => void api(`/tags/${tag.id}/starters/${branch.starterId}`, 'DELETE').then(loadTags, problem => setError((problem as Error).message))}>×</button></span>)}{addingLabel ? <form className="label-add" onSubmit={event => void addLabel(event)}><label>New label<input name="label" maxLength={60} autoFocus /></label><button type="submit">Add</button><button type="button" className="secondary-button" onClick={() => setAddingLabel(false)}>Cancel</button></form> : <button type="button" className="text-button" onClick={() => setAddingLabel(true)}>+ Add label</button>}</div>
      {!archived&&<div className="scene-drawer-turn-actions" aria-label="Update thread turn">{turnButtons()}</div>}
      {branch.refreshError && <p className="refresh-warning" role="status"><strong>Refresh needs attention:</strong> {branch.refreshError}</p>}
      <ThreadRecap branch={branch} status={displayedStatus} days={posted} />
      <StorySoFar branch={branch} status={displayedStatus} onChange={onChange} />
      <div className="branch-manage">
        <p className="field-help">Changes save when you leave a field.</p>
        <form ref={formRef} className="tracking-form branch-editor" onSubmit={event => event.preventDefault()} onFocus={event => { savedSnapshot.current ??= snapshot(event.currentTarget) }} onChange={event => { setSaveState('unsaved'); saveFormDraft(draftKey, event.currentTarget) }} onBlur={event => void save(event.currentTarget)}>
          <fieldset className="drawer-fieldset">
            <legend>Thread</legend>
            <label>Thread title<input key={isAuto ? 'names' : 'own'} name="title" maxLength={300} defaultValue={branch.title}/><span className="field-help">{isAuto ? 'Made from the character names, and kept up to date. Type over it to use your own.' : 'Your title stays as you typed it. Clear it to use character names.'}</span></label>
            {isAuto && <label>Short label <span className="field-help">(optional)</span><input name="label" maxLength={40} defaultValue={branch.titleLabel ?? ''}/><span className="field-help">Goes after the names, to tell apart threads with the same characters.</span></label>}
            <label className="drawer-field-wide">Premise<textarea ref={premiseRef} name="description" rows={3} maxLength={20000} defaultValue={kept?.description ?? branch.description ?? ''} onInput={event => { event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = Math.min(event.currentTarget.scrollHeight, 360) + 'px' }}/><span className="field-help">What this thread is about.</span></label>
          </fieldset>
          <fieldset className="drawer-fieldset">
            <legend>Your notes</legend>
            <label className="drawer-field-wide">Story so far, in your words<textarea name="userRecap" rows={3} maxLength={1000} defaultValue={kept?.userRecap ?? branch.userRecap ?? ''}/><span className="field-help">What to remember before your next reply. Shows on the thread's card.</span></label>
            <label className="drawer-field-wide">Thread notes<textarea name="notes" rows={3} maxLength={20000} defaultValue={kept?.notes ?? branch.notes}/></label>
          </fieldset>
          <fieldset className="drawer-fieldset">
            <legend>Tracking</legend>
            <label>Writing partner<input name="partnerName" list={`partners-${branch.id}`} maxLength={200} autoComplete="off" defaultValue={branch.partnerLabel ?? ''}/><datalist id={`partners-${branch.id}`}>{options.partners.map(partnerOption => <option key={partnerOption.id} value={partnerOption.name}/>)}</datalist><span className="field-help">Pick someone you've written with, or type someone new. Leave blank for no partner.</span></label>
            <label>Partner characters<input name="partnerMuses" maxLength={500} defaultValue={(branch.partnerMuses??[]).join(', ')}/><span className="field-help">Who they play here, separated by commas. Left blank, the card shows their blog name.</span></label>
            {!archived&&<label>Whose turn<select key={status} name="status" defaultValue={status}>{REPLY_STATUSES.filter(status=>status!=='archived').map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>}
            <label>Remind me on<input name="nextCheckAt" type="date" defaultValue={branch.nextCheckAt?.slice(0, 10) ?? ''}/><span className="field-help">From that date this thread counts as a reminder on your Dashboard, and in browser reminders if you turned them on.</span></label>
          </fieldset>
          <div className="branch-editor-footer">
            <span className="branch-save-state" role="status" aria-live="polite">{saveState === 'unsaved' ? 'Unsaved changes' : saveState === 'saving' ? 'Saving...' : saveState === 'error' ? 'Could not save' : 'All changes saved'}</span>
            {branch.starterArchived === 1 && <button type="button" className="secondary-button" disabled={busy} onClick={async () => { try { setBusy(true); setError(''); await api('/starters/' + branch.starterId + '/restore', 'POST'); await onChange() } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) } }}>Restore thread</button>}
            {branch.status==='archived'&&branch.starterArchived!==1&&<button type="button" className="secondary-button" disabled={busy} onClick={async()=>{try{setBusy(true);setError('');await api('/branches/' + branch.id + '/restore','POST');await onChange()}catch(problem){setError((problem as Error).message)}finally{setBusy(false)}}}>Restore reply</button>}
            {!archived&&<button type="button" className="secondary-button" disabled={busy} onClick={async()=>{try{setBusy(true);setError('');await api('/starters/' + branch.starterId + '/finish','POST');toast(`Finished “${branch.title}”.`,undoStarterArchive(branch.starterId));await onChange()}catch(problem){setError((problem as Error).message)}finally{setBusy(false)}}}>Mark thread finished</button>}
            {!archived&&<button type="button" className="secondary-button" disabled={busy} onClick={async()=>{try{setBusy(true);setError('');await api('/branches/' + branch.id + '/archive','POST');await onChange()}catch(problem){setError((problem as Error).message)}finally{setBusy(false)}}}>Archive reply</button>}
            <button type="button" className="danger-button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete thread</button>
          </div>
          {confirmDelete && <div className="inline-confirm" role="alert"><p><strong>Delete this entire thread and all of its replies?</strong> This can't be undone.</p><div><button type="button" className="danger-button" disabled={busy} onClick={() => void deleteThread()}>{busy ? 'Deleting...' : 'Delete thread'}</button><button type="button" className="secondary-button" onClick={() => setConfirmDelete(false)}>Keep it</button></div></div>}
          {error && <p role="alert">{error}</p>}
        </form>
      </div>
    </div></dialog>}
  </article>
}
