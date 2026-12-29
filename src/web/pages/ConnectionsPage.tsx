import { confirmAction } from '../lib/confirm'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { api } from '../lib/api'
import { useEntered } from '../lib/motion'
import { humanTag } from '../lib/tumblr-links'
import AssignBlogForm, { blogLabel, type Assignment, type Connection } from '../components/AssignBlogForm'
import { takeConnectReturn } from '../components/SetupChecklist'

// Why a Tumblr connection attempt came back here (set by /api/tumblr/connect and /callback).
const CONNECT_ERRORS:Record<string,string>={
  '400':"Tumblr didn't finish connecting. The link may have expired, or access wasn't allowed. Try connecting again.",
  '401':'Sign in to RP Thread Buddy first, then connect Tumblr again.',
  '403':'This browser is signed in to a different RP Thread Buddy account than the one that started connecting. Sign in to that account, then connect again.',
  '429':'Too many connection attempts. Wait a minute, then try again.',
}
const fmtTime=(value:string)=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))

export default function ConnectionsPage() {
  const [connections, setConnections] = useState<Connection[]>([]), [loaded, setLoaded] = useState(false), [characters, setCharacters] = useState<{ id: string; name: string; color?: string | null }[]>([])
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [assigning, setAssigning] = useState(false), [busy, setBusy] = useState(false)
  const alive = useRef(true)
  const load = () => Promise.all([api<Connection[]>('/connections'), api<typeof characters>('/characters')]).then(([nextConnections, cast]) => {
    if (!alive.current) return
    setConnections(nextConnections); setCharacters(cast); setLoaded(true)
  })
  useEffect(() => {
    alive.current = true
    const params = new URLSearchParams(window.location.hash.split('?')[1] ?? ''), failed = params.get('tumblr_error')
    // Connecting from the setup list goes back to it; a failure stays here, where the reason is explained.
    if ((params.has('connected') || failed) && takeConnectReturn() && !failed) { window.location.replace('#dashboard'); return }
    if (params.has('connected')) setNotice('Tumblr connected. Now give each character their blog.')
    if (failed) setError(CONNECT_ERRORS[failed] ?? "Tumblr didn't answer. Try connecting again in a few minutes.")
    if (window.location.hash.includes('?')) window.history.replaceState(null, '', '#connections') // a reload shouldn't repeat the message
    void load().catch(problem => { if (alive.current) setError((problem as Error).message) })
    return () => { alive.current = false }
  }, [])
  const entered = useEntered(loaded)
  async function change(question: string, label: string, path: string, done: string) {
    if (!await confirmAction(question, label)) return
    setBusy(true); setError(''); setNotice('')
    try { await api(path, 'DELETE'); setNotice(done); await load() } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  const removeAccount = (connection: Connection) => change('Remove this Tumblr account? Your threads and character assignments stay, but they stop refreshing until you connect the account again.', 'Remove account', `/connections/${connection.id}`, 'Tumblr account removed.')
  const unassign = (connection: Connection, item: Assignment) => change(`Take ${item.characterName} off ${blogLabel(item.blogIdentifier)}? Their threads and history stay. New posts on that blog stop counting as theirs.`, `Take ${item.characterName} off`, `/connections/${connection.id}/blogs/${item.id}`, `${item.characterName} no longer writes on ${blogLabel(item.blogIdentifier)}. Their threads are unchanged.`)
  const assignForm = <AssignBlogForm connections={connections} characters={characters} onAssigned={async message => { setAssigning(false); setError(''); setNotice(message); await load() }} />
  const hasAccounts = connections.length > 0, assigned = new Set(connections.flatMap(connection => connection.assignments.map(item => item.characterId)))
  const everyoneAssigned = characters.length > 0 && characters.every(character => assigned.has(character.id))
  return <section aria-labelledby="page-title" className="rd-connections">
    <div className="connections-heading"><div><h1 id="page-title" className="page-heading">Connected accounts</h1><p className="page-description">Thread Buddy reads posts on your blogs to see whose turn it is. It never posts, likes or follows for you.</p></div>{hasAccounts && <a className="button secondary-button" href="/api/tumblr/connect">Connect another account</a>}</div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status" className="success-pulse">{notice}</p>}
    {hasAccounts && characters.length > 0 && <section className="tracking-card connection-assignment"><div className="assignment-copy"><h2>{everyoneAssigned ? 'Every character has a blog' : 'Give a character their blog'}</h2><p>{everyoneAssigned ? 'You can add another blog or shared-blog tag any time.' : 'Pick a character and the blog they post from.'} Adding one never removes another, and threads stay as they are.</p>{everyoneAssigned && <button type="button" className="secondary-button" aria-expanded={assigning} onClick={() => setAssigning(!assigning)}>{assigning ? 'Close' : 'Add another blog or tag'}</button>}</div>{(assigning || !everyoneAssigned) && assignForm}</section>}
    {hasAccounts && characters.length === 0 && <section className="tracking-card connection-assignment"><div className="assignment-copy"><h2>Add a character to give them a blog</h2><p>Your blogs are connected. Each one belongs to a character, so add your first character next.</p></div><a className="button" href="#characters?add=1">Add a character</a></section>}
    {loaded && !hasAccounts && <section className="empty-state connections-empty"><h2>Connect Tumblr once, track every blog</h2><p>One Tumblr login covers your main blog and every sideblog on it. You choose which character writes on which blog next.</p><a className="button" href="/api/tumblr/connect">Connect Tumblr</a></section>}
    <div className="connection-list" data-entered={entered ? '' : undefined}>{connections.map((connection, index) => {
      const broken = connection.status !== 'active' || Boolean(connection.lastError)
      return <article className="tracking-card connection-card rd-connection" style={{ '--i': index } as CSSProperties} key={connection.id}>
        <header className="rd-connection-head"><div><h2>Tumblr account{connections.length > 1 ? ` ${index + 1}` : ''}</h2><p className="connection-sync"><strong>{connection.status === 'active' ? 'Connected' : 'Needs reconnecting'}</strong>{connection.lastSynced ? ` · last checked ${fmtTime(connection.lastSynced)}` : ''}</p></div><button type="button" className="text-button connection-remove" disabled={busy} onClick={() => void removeAccount(connection)}>Remove account</button></header>
        {broken && <p className="connection-sync-error" role="alert">{connection.lastError ? `Last check failed${connection.lastErrorAt ? ` on ${fmtTime(connection.lastErrorAt)}` : ''}: ${connection.lastError} ` : ''}<a href="/api/tumblr/connect">Reconnect Tumblr</a></p>}
        {connection.blogs.length ? <><p className="field-help">Your main blog and every sideblog on this login. Tumblr treats them as one account, so any of them can hold a character.</p><ul className="blog-list">{connection.blogs.map(value => { const writers = connection.assignments.filter(item => item.blogIdentifier === value); return <li key={value} data-assigned={writers.length > 0 || undefined}><div className="connected-blog-heading"><strong className="rd-blog-name">{blogLabel(value)}</strong><span>{writers.length ? `${writers.length} ${writers.length === 1 ? 'character' : 'characters'}` : 'No character yet'}</span></div>{writers.length > 0 && <ul className="connection-assignment-list">{writers.map(item => <li key={item.id} style={{ '--cc': characters.find(one => one.id === item.characterId)?.color ?? undefined } as CSSProperties}><span><strong>{item.characterName}</strong> {item.characterTag ? <>posts tagged <span className="rd-tag">#{humanTag(item.characterTag)}</span></> : 'writes every post here'}</span><button type="button" className="text-button" disabled={busy} aria-label={`Unassign ${item.characterName} from ${blogLabel(value)}`} onClick={() => void unassign(connection, item)}>Unassign</button></li>)}</ul>}</li> })}</ul></> : <p>Tumblr sent back no blogs for this account. <a href="/api/tumblr/connect">Reconnect Tumblr</a> to try again.</p>}
      </article> })}</div>
  </section>
}
