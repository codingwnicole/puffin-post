import { useEffect, useState } from 'react'
import type { NameSource, titlesToReview } from '../../db/repositories/titles'
import { api } from '../lib/api'
import { toast } from '../lib/toast'
import ThreadTitle, { NameTheirCharacter } from '../components/ThreadTitle'

type Item = Awaited<ReturnType<typeof titlesToReview>>[number]
// Where each name came from, in the writer's terms.
const FOUND: Record<NameSource, string> = {
  you: 'a name you gave', post: 'named in the post', tag: 'named in a tag', remembered: "a name you've confirmed for this partner", own_character: 'your own character on that blog',
  partner_name: "the partner's name", blog: "the partner's blog, because no name was found", nobody: 'nobody yet, because no partner is set',
}

/** Threads from before automatic titles. Nothing changes until the writer picks it here. */
export default function ThreadTitlesPage() {
  const [items, setItems] = useState<Item[]>(), [picked, setPicked] = useState<Record<string, boolean>>({}), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  // Titles that look typed by a person start unticked.
  const isPicked = (item: Item) => picked[item.id] ?? !item.handwritten
  const load = async () => setItems((await api<{ items: Item[] }>('/starters/titles')).items)
  useEffect(() => {
    let active = true
    api<{ items: Item[] }>('/starters/titles').then(next => { if (active) setItems(next.items) }).catch(problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [])
  async function decide(choice: 'apply' | 'keep', chosen: Item[]) {
    setBusy(true); setError('')
    try {
      await api('/starters/titles', 'POST', { [choice]: chosen.map(item => item.id) })
      await load()
      toast(`${choice === 'apply' ? 'Changed' : 'Kept'} ${chosen.length} thread ${chosen.length === 1 ? 'title' : 'titles'}.`,
        async () => { await api('/starters/titles', 'POST', { restore: chosen.map(item => ({ id: item.id, title: item.current })) }); await load() })
    } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  const chosen = items?.filter(isPicked) ?? []
  return <section aria-labelledby="titles-title"><a href="#dashboard">Back to Home</a>
    <h1 id="titles-title" className="page-heading">Thread titles</h1>
    <p className="page-description">Thread Buddy can title threads with your characters' names and keep them up to date. These threads came before that. Pick the ones to change; the rest stay as they are.</p>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p role="status">Loading titles…</p>}
    {items?.length === 0 && <div className="empty-state"><h2>No titles to review</h2><p>New threads get their characters' names on their own. To rename one, open its details from Home.</p><a className="button" href="#dashboard">Go to Home</a></div>}
    {items && items.length > 0 && <>
      <ul className="rd-title-review">{items.map(item => <li key={item.id} className="tracking-card">
        <label><input type="checkbox" checked={isPicked(item)} disabled={busy} onChange={event => setPicked(all => ({ ...all, [item.id]: event.target.checked }))} />
          <span><span className="rd-title-was"><span>Now: </span><ThreadTitle title={item.current} /></span><strong><span>New: </span><ThreadTitle title={item.proposed} /></strong></span></label>
        <p className="field-help">Partner: {item.sources.map(source => FOUND[source]).join('; ')}.{item.current === item.proposed ? ' The words are the same; choosing it means a renamed character updates it.' : item.handwritten ? ' Your title looks typed by you, so it starts unticked.' : ''}</p>
        {item.unnamed.map(branch => <NameTheirCharacter key={branch.branchId} branchId={branch.branchId} partner={branch.partner} onSaved={load} />)}
      </li>)}</ul>
      <div className="actions rd-title-actions"><button type="button" disabled={busy || !chosen.length} onClick={() => void decide('apply', chosen)}>{busy ? 'Saving…' : `Change ${chosen.length} ${chosen.length === 1 ? 'title' : 'titles'}`}</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void decide('keep', items)}>Keep all my current titles</button></div>
    </>}
  </section>
}
