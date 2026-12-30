import ThreadTitle from '../components/ThreadTitle'
import { useEffect, useState } from 'react'
import { api, staleGet, type TrackingOptions } from '../lib/api'
import type { InboxBranch } from '../../db/repositories/branches'
import { STALE_DAYS } from '../components/BranchRow'
import { tripOf, waitingDays } from '../lib/away'
import { tumblrThreadHref } from '../lib/tumblr-links'
import AddThreadDialog, { starterPayload } from '../components/AddThreadDialog'
import { toast } from '../lib/toast'
import { usePreviews } from '../lib/previews'

type Activity = { id: string; blogIdentifier: string; actor: string; timestamp: string; postId: string | null; preview: string | null; sourceUrl: string | null; threadKey?: string | null }
type Character = { id: string; name: string }
type BlogState = { blogIdentifier: string; status: 'ok' | 'error'; error: string | null; oldestTimestamp: string | null; exhausted: boolean }
type ActivityResponse = { asks: Activity[]; mentions: Activity[]; threadCandidates: Activity[]; blogs: BlogState[]; diagnostics: string[] }

function blogLabel(value: string) { return value.replace(/\.tumblr\.com$/i, '') }

function postUrl(item: Activity) {
  if (item.sourceUrl) return item.sourceUrl
  if (!item.postId || item.actor === 'anonymous') return null
  return 'https://www.tumblr.com/' + item.actor.replace(/\.tumblr\.com$/i, '') + '/' + item.postId
}

function fetchActivity(blog?: string | null, before?: string | null) {
  const params = new URLSearchParams()
  if (blog) params.set('blog', blog)
  if (before) params.set('before', before)
  const query = params.toString()
  return api<ActivityResponse>(`/tumblr-activity${query ? `?${query}` : ''}`)
}

const NO_BRANCHES: InboxBranch[] = []
export default function TumblrActivityPage() {
  const [asks, setAsks] = useState<Activity[]>([])
  const [mentions, setMentions] = useState<Activity[]>([])
  const [threadCandidates, setThreadCandidates] = useState<Activity[]>([])
  const [diagnostics, setDiagnostics] = useState<string[]>([])
  const [blogs, setBlogs] = useState<BlogState[]>([])
  const [availableBlogs, setAvailableBlogs] = useState<BlogState[]>([])
  const [blogFilter, setBlogFilter] = useState('')
  const [characters, setCharacters] = useState<Character[]>([])
  const [selectedCharacters, setSelectedCharacters] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({})
  const [needsBlog, setNeedsBlog] = useState<Record<string, boolean>>({})
  const [hasMore, setHasMore] = useState(false)
  const [oldestShown, setOldestShown] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  function applyResponse(response: ActivityResponse, replace: boolean) {
    setBlogs(response.blogs)
    setAvailableBlogs(current => {
      const next = new Map(current.map(blog => [blog.blogIdentifier, blog]))
      response.blogs.forEach(blog => next.set(blog.blogIdentifier, blog))
      return [...next.values()].sort((a, b) => a.blogIdentifier.localeCompare(b.blogIdentifier))
    })
    setDiagnostics(response.diagnostics)
    if (replace) {
      setAsks(response.asks); setMentions(response.mentions); setThreadCandidates(response.threadCandidates)
    } else {
      setAsks(current => { const seen = new Set(current.map(item => item.id)); return [...current, ...response.asks.filter(item => !seen.has(item.id))] })
      setMentions(current => { const seen = new Set(current.map(item => item.id)); return [...current, ...response.mentions.filter(item => !seen.has(item.id))] })
      setThreadCandidates(current => { const seen = new Set(current.map(item => item.id)); return [...current, ...response.threadCandidates.filter(item => !seen.has(item.id))] })
    }
    const oldestTimestamps = response.blogs.filter(blog => blog.status === 'ok' && blog.oldestTimestamp !== null).map(blog => new Date(blog.oldestTimestamp as string).getTime())
    setOldestShown(oldestTimestamps.length > 0 ? new Date(Math.min(...oldestTimestamps)).toISOString() : null)
    // exhausted = Tumblr returned no (more) items for that blog. A blog with items may have
    // older pages, so leave Load older up; a load that comes back empty flips it off.
    setHasMore(response.blogs.some(blog => blog.status === 'ok' && !blog.exhausted))
  }

  const [trackedRows, setTracked] = useState<InboxBranch[] | null>(null)
  usePreviews(trackedRows ?? NO_BRANCHES, update => setTracked(current => current && current.map(update)))
  useEffect(() => { let active = true; staleGet<{ branches: InboxBranch[] }>('/inbox').then(next => { if (active) setTracked(Array.isArray(next?.branches) ? next.branches : []) }).catch(() => { if (active) setTracked([]) }); return () => { active = false } }, [])
  useEffect(() => {
    let active = true
    setError(''); setMessage('')
    if (!blogFilter) setLoaded(false)
    void (blogFilter ? api<ActivityResponse>(`/tumblr-activity?blog=${encodeURIComponent(blogFilter)}`) : staleGet<ActivityResponse>('/tumblr-activity'))
      .then(response => { if (active) { applyResponse(response, true); setLoaded(true) } })
      .catch(problem => { if (active) { setError(problem.message); if (!blogFilter) setLoaded(true) } })
    if (!blogFilter) staleGet<Character[]>('/characters').then(setCharacters).catch(() => undefined)
    return () => { active = false }
  }, [blogFilter])

  useEffect(() => {
    if (blogs.length > 0) void api('/tumblr-activity/mark-seen', 'POST').catch(() => undefined)
  }, [blogs.length])

  function loadOlder() {
    if (!oldestShown) return
    setBusy('older'); setError(''); setMessage('')
    void fetchActivity(blogFilter || null, oldestShown)
      .then(response => {
        const count = response.asks.length + response.mentions.length + response.threadCandidates.length
        if (count === 0) { setHasMore(false); setMessage('That was the oldest activity.') }
        else { applyResponse(response, false) }
      })
      .catch(problem => setError(problem.message))
      .finally(() => setBusy(''))
  }

  // "Add to tracker" opens the full Add a thread form (owner request): the same fields and the same empty premise as the
  // Dashboard, instead of a one-click save whose premise was the post's opening lines.
  const [adding, setAdding] = useState<Activity | null>(null), [addBusy, setAddBusy] = useState(false), [addError, setAddError] = useState('')
  const [trackingOptions, setTrackingOptions] = useState<TrackingOptions | null>(null)
  function openAdd(item: Activity) {
    if (!postUrl(item)) { setItemErrors(current => ({ ...current, [item.id]: 'Tumblr did not provide a usable post link for this tag' })); return }
    setAddError(''); setError(''); setMessage(''); setAdding(item)
    if (!trackingOptions) staleGet<TrackingOptions>('/starters/options').then(setTrackingOptions).catch(problem => setAddError((problem as Error).message))
  }
  async function addMention(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const item = adding
    if (!item) return
    setAddBusy(true); setAddError(''); setItemErrors(current => { const next = { ...current }; delete next[item.id]; return next }); setNeedsBlog(current => { const next = { ...current }; delete next[item.id]; return next })
    try {
      await api('/starters', 'POST', starterPayload(event.currentTarget))
      // Remove the tracked item from local state instead of reloading the whole page.
      const isSameThread = (other: Activity) => item.threadKey ? other.threadKey === item.threadKey : other.id === item.id
      setMentions(current => current.filter(mention => !isSameThread(mention)))
      setThreadCandidates(current => current.filter(candidate => !isSameThread(candidate)))
      setMessage('Starter added to your tracker.')
      setAdding(null)
    } catch (problem) {
      const fail = problem as Error & { code?: string }
      // A missing character blog is a setup gap the user can fix in-place; route it there.
      setAddError(fail.code === 'character_needs_blog' ? 'Assign a Tumblr blog to this character before tracking a thread (Connected accounts).' : fail.message)
      setNeedsBlog(current => ({ ...current, [item.id]: fail.code === 'character_needs_blog' }))
    } finally { setAddBusy(false) }
  }

  async function dismissCandidate(item: Activity) {
    if (!item.postId) return
    setError(''); setMessage(''); setBusy(item.id)
    // Optimistic: remove the row now, confirm with the server, roll back on failure.
    const wasInCandidates = threadCandidates.some(candidate => candidate.id === item.id)
    const wasInMentions = mentions.some(mention => mention.id === item.id)
    setThreadCandidates(current => current.filter(candidate => candidate.id !== item.id))
    setMentions(current => current.filter(mention => mention.id !== item.id))
    // Dismiss the whole thread (its root) when known, so the next reblog in it doesn't resurface.
    const [rootBlog, rootPost] = item.threadKey?.split(':') ?? []
    const target = rootBlog && rootPost ? { blogIdentifier: rootBlog, postId: rootPost } : { blogIdentifier: item.blogIdentifier, postId: item.postId }
    try {
      await api('/tumblr-activity/dismissals', 'POST', target)
      toast(`Dismissed “${blogLabel(item.blogIdentifier)}”.`, () => api('/tumblr-activity/dismissals', 'DELETE', target))
    } catch (problem) {
      if (wasInCandidates) setThreadCandidates(current => [...current, item])
      if (wasInMentions) setMentions(current => [...current, item])
      setError((problem as Error).message)
    } finally { setBusy('') }
  }

  const failedBlogs = blogs.filter(blog => blog.status === 'error')
  // What Thread Buddy already knows from tracked threads, so this page never opens on empty panels.
  const tracked = (trackedRows ?? []).filter(branch => !branch.archivedAt && branch.starterArchived !== 1)
  const needsEye = tracked.filter(branch => branch.refreshError || (branch.status === 'your_turn' && (waitingDays(branch.lastActivityAt, tripOf(branch)) ?? 0) >= STALE_DAYS))
  const recent = tracked.filter(branch => branch.lastActivityAt && branch.latestReplyExcerpt).sort((a, b) => Date.parse(b.lastActivityAt!) - Date.parse(a.lastActivityAt!)).slice(0, 5)
  const partners = Object.entries(tracked.reduce<Record<string, number>>((all, branch) => { const name = blogLabel(branch.partnerLabel ?? ''); if (name) all[name] = (all[name] ?? 0) + 1; return all }, {})).sort((a, b) => b[1] - a[1])
  // Never claim the queue is complete (or empty) while a blog failed to load.
  const incomplete = failedBlogs.length > 0

  return <section aria-labelledby="activity-title">
    {adding && trackingOptions && <AddThreadDialog options={trackingOptions} busy={addBusy} error={addError} postUrl={postUrl(adding) ?? ''} characterId={selectedCharacters[adding.id] ?? ''} source={`From Tumblr activity: ${adding.id.startsWith('post:') ? 'a recent post on ' + blogLabel(adding.blogIdentifier) : (adding.actor === 'anonymous' ? 'a Tumblr member' : blogLabel(adding.actor)) + ' tagged ' + blogLabel(adding.blogIdentifier)}. Check the details, then add it. The premise is yours to write; the post is shown below the field for reference.`} onSubmit={event => void addMention(event)} onClose={() => setAdding(null)} />}
    <h1 className="page-heading" id="activity-title">Tumblr activity</h1>
    <p className="page-description">New asks, tagged posts, and possible threads from your connected Tumblr blogs, in one small review queue.</p>
    {error && <p role="alert">{error}</p>}{message && <p role="status" className="success-pulse">{message}</p>}
    {failedBlogs.length > 0 && <p role="alert" className="refresh-warning">Could not load: {failedBlogs.map(blog => blogLabel(blog.blogIdentifier)).join(', ')}. Items from those blogs are missing from this list.</p>}
    {diagnostics.length > 0 && <p role="alert" className="refresh-warning">Could not check {diagnostics.join('; ')}</p>}
    {availableBlogs.length > 0 && <div className="activity-controls">
      <label className="activity-blog-filter">Blog<select value={blogFilter} onChange={event => setBlogFilter(event.target.value)}><option value="">All blogs</option>{availableBlogs.map(blog => <option key={blog.blogIdentifier} value={blog.blogIdentifier}>{blogLabel(blog.blogIdentifier)}</option>)}</select></label>
      {hasMore && <button className="secondary-button" disabled={busy === 'older'} onClick={loadOlder}>{busy === 'older' ? 'Loading...' : 'Load older'}</button>}
    </div>}
    {!loaded ? (
      <div className="skeletons" aria-hidden="true">
        <div className="skeleton-row"><div className="skeleton-line skeleton-line-avatar" /><div className="skeleton-lines"><div className="skeleton-line" /><div className="skeleton-line skeleton-line-short" /></div></div>
        <div className="skeleton-row"><div className="skeleton-line skeleton-line-avatar" /><div className="skeleton-lines"><div className="skeleton-line" /><div className="skeleton-line skeleton-line-short" /></div></div>
        <div className="skeleton-row"><div className="skeleton-line skeleton-line-avatar" /><div className="skeleton-lines"><div className="skeleton-line" /><div className="skeleton-line skeleton-line-short" /></div></div>
      </div>
    ) : (
    <>
    {trackedRows && (tracked.length ? <section className="tracking-card rd-activity-known" aria-labelledby="known-title">
      <h2 id="known-title">From your tracked threads</h2>
      <h3>Needs your eye</h3>
      {needsEye.length ? <ul className="rd-plain-list">{needsEye.map(branch => { const href = tumblrThreadHref(branch); return <li key={branch.id}><a href={href ?? `#starter/${branch.starterId}`} {...(href ? { target: '_blank', rel: 'noopener noreferrer' } : {})}><strong><ThreadTitle title={branch.title} /></strong></a> <span>{branch.refreshError ? `Refresh needs attention: ${branch.refreshError}` : `Your turn for ${waitingDays(branch.lastActivityAt, tripOf(branch))} days`}</span></li> })}</ul> : <p>Nothing overdue or broken: every tracked thread refreshed, and none has waited on you {STALE_DAYS}+ days.</p>}
      {recent.length > 0 && <><h3>Latest tracked posts</h3><ul className="rd-plain-list">{recent.map(branch => <li key={branch.id}><strong><ThreadTitle title={branch.title} /></strong> <time dateTime={branch.lastActivityAt!}>{new Date(branch.lastActivityAt!).toLocaleDateString()}</time><p className="activity-preview">{branch.latestReplyExcerpt}</p></li>)}</ul></>}
      {partners.length > 0 && <><h3>Partner blogs</h3><ul className="rd-chips">{partners.map(([name, count]) => <li key={name} className="rd-chip">@{name} <span className="rd-chip-count">{count} {count === 1 ? 'thread' : 'threads'}</span></li>)}</ul></>}
    </section> : <section className="tracking-card"><h2>From your tracked threads</h2><p>Once you track a thread, overdue replies, refresh problems, the latest posts and your partner blogs show up here.</p><a className="button" href="#quick-add">Track a thread</a></section>)}
    {!availableBlogs.length ? !error && <div className="empty-state"><h2>No Tumblr blogs connected</h2><p>Connect a blog to see its asks, tagged posts and possible threads here.</p><a className="button" href="#connections">Connect Tumblr</a></div> : <>
    <section className="tracking-card">
      <h3>Did you mean to track these?</h3>
      <p className="field-help">Recent posts from your connected blogs that are not in RP Thread Buddy yet. Save the ones that are actually threads; ignore the rest.</p>
      {threadCandidates.length ? threadCandidates.map(item => <article className="activity-row activity-mention" key={item.id}><div><strong>{blogLabel(item.blogIdentifier)}</strong><p>Recent post from your blog</p>{item.preview && <p className="activity-preview">{item.preview}</p>}{postUrl(item) && <p><a href={postUrl(item) ?? ''} target="_blank" rel="noopener noreferrer">Open Tumblr post</a></p>}</div><div className="activity-actions"><label>Track for<select value={selectedCharacters[item.id] ?? ''} onChange={event => setSelectedCharacters(current => ({ ...current, [item.id]: event.target.value }))}><option value="">Choose a character</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label><button disabled={busy === item.id || !postUrl(item)} onClick={() => openAdd(item)}>Add to tracker</button><button className="secondary-button" disabled={busy === item.id} onClick={() => void dismissCandidate(item)}>{busy === item.id ? 'Saving...' : 'Dismiss this'}</button>{!postUrl(item) && <span className="field-help">No post link to track.</span>}{itemErrors[item.id] && <span role="alert">{itemErrors[item.id]}{needsBlog[item.id] && <> <a href="#connections">Assign a blog</a></>}</span>}</div></article>) : <p>{incomplete ? 'Posts from the failed blogs are missing.' : 'No untracked recent posts found.'}</p>}
    </section>
    <section className="tracking-card">
      <h3>Tagged posts</h3>
      {mentions.length ? mentions.map(item => <article className="activity-row activity-mention" key={item.id}><div><strong>{item.actor === 'anonymous' ? 'Tumblr member' : blogLabel(item.actor)}</strong><p>tagged {blogLabel(item.blogIdentifier)} &middot; {new Date(item.timestamp).toLocaleString()}</p>{item.preview && <p className="activity-preview">{item.preview}</p>}{postUrl(item) && <p><a href={postUrl(item) ?? ''} target="_blank" rel="noopener noreferrer">Open Tumblr post</a></p>}</div><div className="activity-actions"><label>Track for<select value={selectedCharacters[item.id] ?? ''} onChange={event => setSelectedCharacters(current => ({ ...current, [item.id]: event.target.value }))}><option value="">Choose a character</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label><button disabled={busy === item.id || !postUrl(item)} onClick={() => openAdd(item)}>Add to tracker</button><button className="secondary-button" disabled={busy === item.id} onClick={() => void dismissCandidate(item)}>{busy === item.id ? 'Saving...' : 'Dismiss this'}</button>{!postUrl(item) && <span className="field-help">No post link to track.</span>}{itemErrors[item.id] && <span role="alert">{itemErrors[item.id]}{needsBlog[item.id] && <> <a href="#connections">Assign a blog</a></>}</span>}</div></article>) : <p>{incomplete ? 'Tagged posts from the failed blogs are missing.' : 'No new tagged posts found for your connected blogs.'}</p>}
    </section>
    <section className="tracking-card">
      <h3>Asks</h3>
      {asks.length ? asks.map(ask => <article className="activity-row" key={ask.blogIdentifier + ':' + ask.id}><div><strong>{ask.actor === 'anonymous' ? 'Anonymous ask' : blogLabel(ask.actor)}</strong><p>to {blogLabel(ask.blogIdentifier)} &middot; {new Date(ask.timestamp).toLocaleString()}</p></div><button onClick={async () => { try { await api('/reply-drafts', 'POST', { title: 'Answer ask from ' + (ask.actor === 'anonymous' ? 'anonymous' : blogLabel(ask.actor)), purpose: 'note', notes: 'Tumblr ask received on ' + blogLabel(ask.blogIdentifier) + '.', sourceUrl: 'https://www.tumblr.com/inbox', reminderAt: new Date(Date.now() + 86400000).toISOString() }); window.location.hash = 'parking-lot' } catch (problem) { setError((problem as Error).message) } }}>Remind me tomorrow</button></article>) : <p>{incomplete ? 'Asks from the failed blogs are missing.' : 'No new asks found for the connected character blogs.'}</p>}
    </section>
    </>}
    </>
    )}
  </section>
}
