import { useEffect, useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import type { Quote, Recap } from '../../summaries/recap'
import { api } from '../lib/api'

const name = (blog: string | null) => blog?.replace(/\.tumblr\.com$/i, '') ?? 'a blog that no longer exists'
// Kept in memory only, so opening the same thread twice doesn't ask Tumblr twice and no post text is left on the device.
const seen = new Map<string, Promise<Recap>>()

/** Where the thread stands, in the writers' own words: how it opened, the last lines from each writer, whose turn it is. No AI. */
export default function ThreadRecap({ branch, status, days }: { branch: InboxBranch; status: string; days: number | null }) {
  const key = `${branch.id}:${branch.latestPostId}`
  const [recap, setRecap] = useState<Recap | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  const manual = branch.rootBlogId === 'manual'
  useEffect(() => {
    if (manual) return
    let active = true
    setRecap(null); setError('')
    // A bad answer must cost only this block, never the page around it.
    const read = seen.get(key) ?? api<Recap>(`/branches/${branch.id}/recap`).then(next => { if (!Array.isArray(next.latest)) throw new Error("The recap couldn't be read."); return next })
    seen.set(key, read)
    read.then(next => { if (active) setRecap(next) }, problem => { seen.delete(key); if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [key, manual, tries])

  const turn = status === 'your_turn' ? 'Your turn.' : status === 'their_turn' ? 'Their turn.' : ''
  const why = branch.statusManualOverrideAt && branch.statusManualOverrideAt >= (branch.lastActivityAt ?? '') ? 'You set this yourself.'
    : branch.lastPoster && days !== null ? `${name(branch.lastPoster)} posted last, ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.` : ''
  if (manual && !turn) return null
  const quote = (label: string, { blog, text }: Quote) => <div key={label + blog}><dt>{label} {name(blog)}</dt><dd className="preserve-lines">{text}</dd></div>

  return <section className="rd-story" aria-labelledby={`recap-title-${branch.id}`}>
    <h3 id={`recap-title-${branch.id}`}>Recap</h3>
    {turn && <p className="rd-story-turn"><strong>{turn}</strong> {why}</p>}
    {recap && <>
      <dl className="rd-recap">{recap.opening && quote('Opened by', recap.opening)}{recap.latest.map(each => quote('Last from', each))}</dl>
      <p className="field-help">{recap.gaps ? `At least ${recap.posts}` : recap.posts} {recap.posts === 1 ? 'post' : 'posts'} so far. {recap.gaps && "Some couldn't be read (deleted, private or cut off by Tumblr). "}Quoted from Tumblr, not written by AI.</p>
    </>}
    {!manual && !recap && !error && <p className="field-help" role="status">Reading the thread from Tumblr...</p>}
    {error && <><p role="alert">{error}</p><div className="rd-story-actions"><button type="button" className="secondary-button" onClick={() => setTries(tries + 1)}>Try again</button></div></>}
  </section>
}
