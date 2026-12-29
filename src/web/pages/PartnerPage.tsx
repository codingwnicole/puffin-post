import { useEffect, useRef, useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import BranchRow from '../components/BranchRow'
import { api, clearDraftLocal, peekCache, restoreDraftJson, saveDraftLocal, staleGet, type TrackingOptions } from '../lib/api'
import { usePreviews } from '../lib/previews'

type Blog = { id: string; blogIdentifier: string; displayLabel: string }
type Person = { id: string; displayLabel: string; blogs: Blog[]; threads: InboxBranch[]; plots: { id: string; title: string; notes: string }[] }
const handle = (blog: { displayLabel: string }) => `@${blog.displayLabel.replace(/\.tumblr\.com$/i, '').replace(/^@/, '')}`
const NO_THREADS: InboxBranch[] = []
// Said by the next partner page: separating the blog in the address moves the writer to the person's own address.
let carried = { to: '', said: '' }

// Detail pattern: one person, everything written with them.
export default function PartnerPage({ id }: { id: string }) {
  const [person, setPerson] = useState<Person | null>(null)
  const [partners, setPartners] = useState<(Blog & { sameAs: string | null })[]>([])
  const [options, setOptions] = useState<TrackingOptions>(() => peekCache<TrackingOptions>('/starters/options') ?? { characters: [], partners: [] })
  const [cast, setCast] = useState<{ id: string; color?: string | null }[]>([])
  const [error, setError] = useState('')
  const [plotError, setPlotError] = useState('')
  const [joinError, setJoinError] = useState('')
  const [busy, setBusy] = useState(false)
  const [plotStatus, setPlotStatus] = useState('')
  const [blogStatus, setBlogStatus] = useState('')
  const blogsHeading = useRef<HTMLHeadingElement>(null)
  const plotInput = useRef<HTMLInputElement>(null)
  const draftKey = `partner-plot:${id}`
  const [plot, setPlot] = useState(() => restoreDraftJson<{ title: string; notes: string }>(draftKey) ?? { title: '', notes: '' })
  const active = useRef(true)
  usePreviews(person?.threads ?? NO_THREADS, update => setPerson(current => current && { ...current, threads: current.threads.map(update) }))

  async function reload() {
    const [next, all] = await Promise.all([api<Person>(`/partners/${id}`), api<typeof partners>('/partners')])
    if (active.current) { setPerson(next); setPartners(all) }
  }
  useEffect(() => {
    active.current = true
    reload().catch(problem => { if (active.current) setError((problem as Error).message) })
    staleGet<TrackingOptions>('/starters/options').then(next => { if (active.current) setOptions(next) }).catch(() => {})
    staleGet<typeof cast>('/characters').then(next => { if (active.current && Array.isArray(next)) setCast(next) }).catch(() => {})
    return () => { active.current = false }
  }, [id])
  useEffect(() => {
    // The page being left reloads too, so only the page it was meant for takes the message.
    if (!person || carried.to !== id) return
    setBlogStatus(carried.said); carried = { to: '', said: '' }
    blogsHeading.current?.focus()
  }, [person])

  function typePlot(next: typeof plot) { setPlot(next); setPlotError(''); saveDraftLocal(draftKey, JSON.stringify(next)) }
  async function write(send: () => Promise<unknown>, fail: (message: string) => void) {
    setBusy(true); fail(''); setPlotStatus(''); setBlogStatus('')
    try { await send(); await reload() } catch (problem) { fail((problem as Error).message) } finally { setBusy(false) }
  }
  function addPlot(event: React.FormEvent) {
    event.preventDefault()
    void write(async () => {
      await api('/reply-drafts', 'POST', { ...plot, purpose: 'plotting', partnerId: person!.id })
      clearDraftLocal(draftKey); setPlot({ title: '', notes: '' })
      setPlotStatus('Plot added.'); plotInput.current?.focus()
    }, setPlotError)
  }
  function join(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const picked = partners.find(partner => partner.id === new FormData(event.currentTarget).get('partner'))
    // Their main blog is the one to move, so everything already joined to them comes too.
    if (picked) void write(async () => {
      await api(`/partners/${picked.sameAs ?? picked.id}`, 'PATCH', { sameAs: person!.id })
      // The button was disabled while it worked, and the whole form goes when no one is left to pick.
      setBlogStatus(`Joined ${handle(picked)}. Their threads and plots now show here.`); blogsHeading.current?.focus()
    }, setJoinError)
  }
  function separate(blog: Blog) {
    void write(async () => {
      await api(`/partners/${blog.id}`, 'PATCH', { sameAs: null })
      const said = `Separated ${handle(blog)}.`
      if (blog.id === id) { carried = { to: person!.id, said }; window.location.hash = `partner/${person!.id}`; return }
      setBlogStatus(said); blogsHeading.current?.focus()
    }, setJoinError)
  }

  if (!person) return error ? <p role="alert">{error}</p> : <p role="status">Loading this partner…</p>
  const colorOf = Object.fromEntries(cast.map(member => [member.id, member.color]))
  const finished = person.threads.filter(thread => thread.starterFinishedAt)
  const away = person.threads.filter(thread => !thread.starterFinishedAt && (thread.archivedAt || thread.status === 'archived' || thread.starterArchived === 1))
  const current = person.threads.filter(thread => !finished.includes(thread) && !away.includes(thread))
  const others = partners.filter(partner => !person.blogs.some(blog => blog.id === partner.id))
  const threads = (key: string, title: string, list: InboxBranch[], empty: string) => <section aria-labelledby={`partner-${key}`}>
    <h2 id={`partner-${key}`}>{title}</h2>
    {list.length ? <div className="branch-list">{list.map(branch => <BranchRow key={`${branch.id}:${branch.notes}:${branch.partnerId}`} branch={branch} options={options} onChange={reload} color={colorOf[branch.characterId]} />)}</div> : <p className="field-help">{empty}</p>}
  </section>

  return <section className="rd-partner" aria-labelledby="partner-title">
    <header><a className="text-action" href="#dashboard">← Home</a><h1 id="partner-title" className="page-heading">{handle(person)}</h1><p className="page-description">Everything you have written and plotted together.</p></header>
    {threads('current', 'Current threads', current, 'No current threads with them.')}
    <section aria-labelledby="partner-plots">
      <h2 id="partner-plots">Plots you've talked about</h2>
      {person.plots.length ? <ul className="rd-partner-plots">{person.plots.map(item => <li key={item.id} className="tracking-card"><strong>{item.title}</strong>{item.notes && <p className="preserve-lines">{item.notes}</p>}</li>)}</ul> : <p className="field-help">No plots noted yet.</p>}
      <form className="tracking-card tracking-form" onSubmit={addPlot}>
        <label>Plot<input ref={plotInput} value={plot.title} maxLength={300} required readOnly={busy} onChange={event => typePlot({ ...plot, title: event.target.value })} /></label>
        <label>Notes about the plot<textarea value={plot.notes} rows={3} maxLength={20000} readOnly={busy} onChange={event => typePlot({ ...plot, notes: event.target.value })} /></label>
        {plotError && <p role="alert">{plotError}</p>}
        <button type="submit" disabled={busy}>Add plot</button>
        <p role="status" className="field-help">{plotStatus}</p>
        <p className="field-help">Plots are kept in your <a href="#parking-lot">Notebook</a>.</p>
      </form>
    </section>
    {threads('finished', 'Finished threads', finished, 'No finished threads yet.')}
    {away.length > 0 && threads('away', 'Put away', away, '')}
    {(person.blogs.length > 1 || others.length > 0) && <section aria-labelledby="partner-blogs">
      <h2 id="partner-blogs" ref={blogsHeading} tabIndex={-1}>Their blogs</h2>
      <p role="status" className="field-help">{blogStatus}</p>
      {person.blogs.length > 1 && <ul className="rd-partner-blogs">{person.blogs.map(blog => <li key={blog.id}><span>{handle(blog)}</span>{blog.id !== person.id && <button type="button" className="secondary-button" disabled={busy} aria-label={`Separate ${handle(blog)}`} onClick={() => separate(blog)}>Separate</button>}</li>)}</ul>}
      {others.length > 0 && <form className="tracking-form" onSubmit={join}>
        <label>This is also...<select name="partner" required defaultValue="" onChange={() => setJoinError('')}><option value="" disabled>Pick a partner</option>{others.map(partner => <option key={partner.id} value={partner.id}>{handle(partner)}</option>)}</select></label>
        <button type="submit" className="secondary-button" disabled={busy}>Join</button>
        <p className="field-help">For a writer with more than one blog. Their threads and plots show here together.</p>
      </form>}
      {joinError && <p role="alert">{joinError}</p>}
    </section>}
  </section>
}
