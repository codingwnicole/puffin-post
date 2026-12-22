import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { api, apiUpload, staleGet } from '../lib/api'
import { useNativeDialog } from '../lib/dialog'
import { confirmAction } from '../lib/confirm'
import { suggestColor } from '../lib/character-colors'
import { IMAGE_ACCEPT, IMAGE_HINT, squareIcon } from '../lib/uploads'
import { humanTag } from '../lib/tumblr-links'
import { normalizeCard } from './TradingCard'
import ColorSwatches from './ColorSwatches'
import InitialsAvatar from './InitialsAvatar'
import { formatTag, readTagFormat } from '../lib/tag-format'
import { TagFormatSelect } from './TagFormatSelect'

type Cast = { id: string; name: string; color: string | null }
type Group = { id: string; name: string; characterIds: string[] }
type Connection = { id: string; blogs: string[]; assignments: { characterId: string; blogIdentifier: string; characterTag: string | null }[] }
const blogLabel = (value: string) => value.replace(/\.tumblr\.com$/i, '')
// Remembered per browser from this person's own last add; ids are checked against their data before use.
const LAST_KEY = 'rptb-last-add'
type Last = { groupId?: string; blog?: string }
const readLast = (): Last => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') ?? {} } catch { return {} } }
const STEPS = ['Who', 'Home', 'Look'] as const

/** New character in three steps: Who → Home → Look, with a live card preview. Every field past the name is optional. */
export default function AddCharacterDialog({ cast, onClose, onCreated }: { cast: Cast[]; onClose: () => void; onCreated: (id: string, problem: string) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useNativeDialog(dialogRef)
  const [step, setStep] = useState(0)
  const [groups, setGroups] = useState<Group[]>([]), [connections, setConnections] = useState<Connection[]>([])
  const [name, setName] = useState(''), [quote, setQuote] = useState('')
  const [groupId, setGroupId] = useState(''), [newGroup, setNewGroup] = useState('')
  const [blog, setBlog] = useState(''), [tag, setTag] = useState(''), [tagTouched, setTagTouched] = useState(false)
  const [color, setColor] = useState<string>(() => suggestColor(cast.map(member => member.color)))
  const [icon, setIcon] = useState<File | null>(null), [iconUrl, setIconUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState('')
  useEffect(() => {
    let active = true
    Promise.all([staleGet<Group[]>('/rp-groups'), staleGet<Connection[]>('/connections')]).then(([nextGroups, nextConnections]) => {
      if (!active) return
      if (!Array.isArray(nextGroups) || !Array.isArray(nextConnections)) return
      setGroups(nextGroups); setConnections(nextConnections)
      const last = readLast()
      if (last.groupId && nextGroups.some(group => group.id === last.groupId)) setGroupId(last.groupId)
      if (last.blog && nextConnections.some(connection => connection.blogs.includes(last.blog!))) setBlog(last.blog)
    }).catch(() => { /* RP and blog pickers stay empty; the name alone still saves */ })
    return () => { active = false }
  }, [])
  useEffect(() => () => { if (iconUrl) URL.revokeObjectURL(iconUrl) }, [iconUrl])
  const [tagFormat, setTagFormat] = useState(readTagFormat), suggestedTag = formatTag(name, tagFormat)
  const shownTag = humanTag(tagTouched ? tag : suggestedTag)
  const blogs = connections.flatMap(connection => connection.blogs.map(value => ({ connectionId: connection.id, value, shared: connection.assignments.filter(item => item.blogIdentifier === value).length })))
  const chosenBlog = blogs.find(item => item.value === blog)
  const dirty = Boolean(name || quote || newGroup || icon)

  async function close() { if (busy) return; if (dirty && !await confirmAction('Close without adding this character? What you typed will be lost.')) return; onClose() }
  // "Same setup as" copies RP and blog from one of this person's own characters, on request only.
  function sameAs(id: string) {
    const group = groups.find(item => item.characterIds.includes(id)); if (group) { setGroupId(group.id); setNewGroup('') }
    const assignment = connections.flatMap(connection => connection.assignments).find(item => item.characterId === id); if (assignment) setBlog(assignment.blogIdentifier)
  }
  async function save() {
    if (!name.trim()) { setStep(0); setError('Give your character a name.'); return }
    setBusy(true); setError('')
    try {
      const created = await api<{ id: string }>('/characters', 'POST', { name: name.trim(), color, state: 'active' })
      // The character exists from here; later steps report their own failure without losing it.
      const problems: string[] = []
      const attempt = async (label: string, work: () => Promise<unknown>) => { try { await work() } catch (problem) { problems.push(`${label}: ${(problem as Error).message}`) } }
      if (quote.trim()) await attempt('Quote', () => api(`/characters/${created.id}/card`, 'PUT', { ...normalizeCard({ quote: quote.trim() }) }))
      let rp = groupId
      if (newGroup.trim()) await attempt('RP', async () => { rp = (await api<{ id: string }>('/rp-groups', 'POST', { name: newGroup.trim() })).id })
      if (rp) await attempt('RP', () => api(`/rp-groups/${rp}/characters`, 'POST', { characterId: created.id }))
      if (chosenBlog) await attempt('Blog', () => api(`/connections/${chosenBlog.connectionId}/blogs`, 'POST', { characterId: created.id, blogIdentifier: chosenBlog.value, displayLabel: chosenBlog.value, characterTag: chosenBlog.shared || tag.trim() ? shownTag : '' }))
      if (icon) await attempt('Icon', async () => { const form = new FormData(); form.set('icon', await squareIcon(icon)); await apiUpload(`/characters/${created.id}/icon`, form) })
      try { localStorage.setItem(LAST_KEY, JSON.stringify({ groupId: rp || undefined, blog: blog || undefined })) } catch { /* convenience only */ }
      onCreated(created.id, problems.length ? `${name.trim()} was added, but some details didn't save. ${problems.join(' ')}` : '')
    } catch (problem) { setError((problem as Error).message); setBusy(false) }
  }

  return <dialog ref={dialogRef} className="rd-dialog rd-add-character" aria-labelledby="add-character-title" onCancel={event => { event.preventDefault(); void close() }}>
    <div className="rd-dialog-card">
      <div className="rd-dialog-heading"><div><h2 id="add-character-title">Add a character</h2><ol className="rd-steps" aria-label="Steps">{STEPS.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined}><button type="button" className="text-button" disabled={!name.trim() && index > 0} onClick={() => setStep(index)}>{index + 1}. {label}</button></li>)}</ol></div><button type="button" className="secondary-button" onClick={() => void close()}>Close</button></div>
      <div className="rd-add-grid">
        <form className="rd-add-form" onSubmit={event => { event.preventDefault(); if (step < 2) { if (!name.trim()) { setError('Give your character a name.'); return } setError(''); setStep(step + 1) } else void save() }}>
          {step === 0 && <>
            <label className="rd-field">Name<input value={name} onChange={event => setName(event.target.value)} required maxLength={200} autoFocus placeholder="Character name" /></label>
            <label className="rd-field">Quote <span className="field-help">(optional, shows on their card)</span><input value={quote} onChange={event => setQuote(event.target.value)} maxLength={300} placeholder="A line that sounds like them" /></label>
          </>}
          {step === 1 && <>
            {cast.length > 0 && <label className="rd-field">Same setup as… <span className="field-help">(optional, copies their RP and blog)</span><select value="" onChange={event => { if (event.target.value) sameAs(event.target.value) }}><option value="">Choose one of your characters</option>{cast.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>}
            <label className="rd-field">RP <span className="field-help">(the group, verse or fandom they write in)</span><select value={groupId} onChange={event => { setGroupId(event.target.value); if (event.target.value) setNewGroup('') }}><option value="">{groups.length ? 'Not in an RP yet' : 'No RPs yet'}</option>{groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
            {!groupId && <label className="rd-field">Or start a new RP<input value={newGroup} onChange={event => setNewGroup(event.target.value)} maxLength={120} placeholder="e.g. your group RP or verse name" /></label>}
            {blogs.length ? <label className="rd-field">Tumblr blog<select value={blog} onChange={event => setBlog(event.target.value)}><option value="">Not yet</option>{blogs.map(item => <option key={item.value} value={item.value}>{blogLabel(item.value)}{item.shared ? ` (shared with ${item.shared})` : ''}</option>)}</select></label>
              : <p className="field-help">No Tumblr connected yet. <a href="/api/tumblr/connect">Connect Tumblr</a> (you can come back and finish this character afterwards).</p>}
            {blog && <><p className="field-help">On a blog several characters share, Thread Buddy finds each one's posts by their tag.{chosenBlog?.shared ? ' This blog is shared, so a tag is needed.' : ' Leave it empty if they write every post on this blog.'}</p>
              {!tagTouched && <TagFormatSelect value={tagFormat} onChange={setTagFormat} />}
              <label className="rd-field">Their tag<input value={tagTouched ? tag : suggestedTag} onChange={event => { setTagTouched(true); setTag(event.target.value) }} maxLength={200} required={Boolean(chosenBlog?.shared)} /></label>
              <p className="field-help">Tag on Tumblr: <code>#{shownTag}</code> <button type="button" className="text-button" onClick={() => void navigator.clipboard?.writeText(`#${shownTag}`).then(() => setCopied('Copied.'), () => setCopied('Copy it by hand; this browser blocked the clipboard.'))}>Copy</button> <span role="status">{copied}</span></p></>}
          </>}
          {step === 2 && <>
            <label className="rd-field">Icon <span className="field-help">({IMAGE_HINT})</span><input type="file" accept={IMAGE_ACCEPT} onChange={event => { const file = event.currentTarget.files?.[0] ?? null; setIcon(file); setIconUrl(file ? URL.createObjectURL(file) : null) }} /></label>
            <ColorSwatches name="new-character-color" value={color} onChange={setColor} legend="Colour (an unused one is picked for you)" />
          </>}
          {error && <p role="alert">{error}</p>}
          <div className="rd-dialog-actions">
            {step > 0 && <button type="button" className="secondary-button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
            {step < 2 ? <button type="submit" className="rd-button-primary">Next</button> : <button type="submit" className="rd-button-primary" disabled={busy}>{busy ? 'Adding…' : `Add ${name.trim() || 'character'}`}</button>}
            {step < 2 && name.trim() && <button type="button" className="text-button" disabled={busy} onClick={() => void save()}>Add now, finish later</button>}
          </div>
        </form>
        <div className="rd-add-preview" aria-label="Preview" style={{ '--cc': color } as CSSProperties}>
          <InitialsAvatar name={name || '?'} color={color} imageUrl={iconUrl} />
          <strong>{name || 'Character name'}</strong>
          {quote && <q>{quote}</q>}
          <small>{[groupId ? groups.find(group => group.id === groupId)?.name : newGroup, blog && blogLabel(blog)].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
    </div>
  </dialog>
}
