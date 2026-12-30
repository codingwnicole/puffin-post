import { useEffect, useRef, useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import { spokenTitle } from '../../shared/thread-title'
import { countWords } from '../../shared/writing-sprints'
import GoalProgress, { loadGoals, type Goal } from '../components/GoalProgress'
import GifShelf from '../components/GifShelf'
import ThreadTitle from '../components/ThreadTitle'
import { api } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { draftSettled, useReplyDraft } from '../lib/reply-draft'
import { tumblrThreadHref } from '../lib/tumblr-links'

type Writing = { branch: InboxBranch; draft: { text: string; savedAt: string } | null }
type Post = { blog: string; text: string; url: string; isOpener: boolean }

/** Split pane: what you are answering, your reply, and the character's gifs. */
export default function WritePage({ id }: { id: string }) {
  const [writing, setWriting] = useState<Writing | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    draftSettled(`reply:${id}`).then(() => api<Writing>(`/branches/${encodeURIComponent(id)}/writing`))
      .then(next => { if (active) setWriting(next) }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [id, attempt])
  return <section className="rd-write" aria-labelledby="write-title">
    <a href="#dashboard">Back to Home</a>
    <h1 className="page-heading" id="write-title">{writing ? <ThreadTitle title={writing.branch.title} /> : 'Write reply'}</h1>
    {error ? <><p role="alert">{error}</p><button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button></>
      : writing ? <div className="rd-write-panes">
        <Theirs branch={writing.branch} />
        <Mine {...writing} />
        <GifShelf characterId={writing.branch.characterId} characterName={writing.branch.characterName} />
      </div> : <p role="status">Opening your draft…</p>}
  </section>
}

function Theirs({ branch }: { branch: InboxBranch }) {
  const manual = branch.rootBlogId === 'manual'
  const [post, setPost] = useState<Post | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (manual) return
    let active = true
    api<Post>(`/branches/${branch.id}/latest-post`).then(next => { if (active) setPost(next) }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [branch.id, manual])
  const href = post?.url ?? tumblrThreadHref(branch)
  return <section className="rd-write-theirs" aria-label={manual ? 'Premise' : 'Their reply'}>
    <h2>{manual ? 'Premise' : post ? post.blog.replace(/\.tumblr\.com$/i, '') : 'Their reply'}</h2>
    {post?.isOpener && <p className="field-help">Opening post</p>}
    {manual ? <p className="preserve-lines rd-write-read">{branch.description || 'No premise yet. You can add one in Details on the thread’s card.'}</p>
      : post ? <p className="preserve-lines rd-write-read">{post.text.trim() ? post.text : 'This reply has no text. Open it on Tumblr to see it.'}</p>
        : error ? <p role="alert">{error}</p> : <p role="status">Reading their reply from Tumblr…</p>}
    {!manual && href && <a href={href} target="_blank" rel="noopener noreferrer">Open on Tumblr</a>}
    {(branch.userRecap || branch.notes) && <details>
      <summary>Your recap and notes</summary>
      {branch.userRecap && <><h3>Story so far</h3><p className="preserve-lines rd-write-read">{branch.userRecap}</p></>}
      {branch.notes && <><h3>Thread notes</h3><p className="preserve-lines rd-write-read">{branch.notes}</p></>}
    </details>}
  </section>
}

function Mine({ branch, draft }: Writing) {
  const { text, setText, state, error, conflict, keepMine, keepTheirs, flush } = useReplyDraft(branch.id, draft)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const [copied, setCopied] = useState('')
  const [busy, setBusy] = useState(false)
  const [turnError, setTurnError] = useState('')
  const [old, setOld] = useState(Boolean(draft && branch.status === 'your_turn' && branch.lastActivityAt && Date.parse(draft.savedAt) < Date.parse(branch.lastActivityAt)))
  const words = countWords(text)
  const [goal, setGoal] = useState<Goal>()
  useEffect(() => {
    let active = true
    // An extra, not part of writing: if it fails the page just shows no goal.
    loadGoals().then(goals => { if (active) setGoal(['day', 'week', 'month'].flatMap(window => goals.filter(g => g.window === window))[0]) }, () => {})
    return () => { active = false }
  }, [])

  async function startFresh() {
    if (!await confirmAction(`Clear your draft for “${spokenTitle(branch.title)}”? You can't get it back.`, 'Clear draft')) return
    setText(''); void flush()
    boxRef.current?.focus()
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied('Copied') }
    catch { boxRef.current?.select(); setCopied("Your browser didn't allow copying. Your reply is selected, so you can copy it by hand.") }
  }
  async function replied() {
    setBusy(true); setTurnError('')
    try {
      if (!await flush()) return // the page already says why
      await api(`/branches/${branch.id}/replied`, 'POST')
      if (boxRef.current) window.location.hash = 'dashboard' // unless the writer has already gone somewhere else
    } catch (problem) { setTurnError((problem as Error).message) } finally { setBusy(false) }
  }

  return <section className="rd-write-mine" aria-labelledby="write-mine">
    <h2 id="write-mine">Your reply</h2>
    {old && !conflict && text === draft?.text && <div className="rd-write-notice" role="status"><p>This draft is from before their last reply.</p><button type="button" className="secondary-button" onClick={() => { setOld(false); boxRef.current?.focus() }}>Keep it</button><button type="button" className="secondary-button" onClick={() => void startFresh()}>Start fresh</button></div>}
    {conflict && <><p role="alert">A different version of this draft was saved somewhere else. Nothing more is saved until you choose one.</p><h3>On this device</h3></>}
    <textarea ref={boxRef} className="rd-write-box" aria-labelledby="write-mine" value={text} onChange={event => { setText(event.target.value); setCopied('') }} />
    {conflict && <>
      <button type="button" className="secondary-button" onClick={() => { keepMine(); boxRef.current?.focus() }}>Keep this device's version</button>
      <h3>Saved elsewhere</h3>
      <p className="preserve-lines rd-write-read">{conflict.text || 'The draft was cleared.'}</p>
      <button type="button" className="secondary-button" onClick={() => { keepTheirs(); boxRef.current?.focus() }}>Keep the one saved elsewhere</button>
    </>}
    <p className="rd-write-meta"><span>{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span><span role="status">{conflict ? '' : state === 'saving' ? 'Saving…' : state === 'unsaved' ? 'Unsaved changes' : state === 'saved' && text ? 'Saved' : ''}</span></p>
    {goal && <GoalProgress goal={goal} />}
    {state === 'error' && <div className="rd-write-notice" role="alert"><p>Not saved yet. Your words are still here. {error}</p><button type="button" className="secondary-button" onClick={() => void flush()}>Try again</button></div>}
    <div className="rd-write-actions">
      <button type="button" disabled={!text} onClick={() => void copy()}>Copy reply</button>
      {branch.status !== 'their_turn' && !branch.archivedAt && branch.starterArchived !== 1 && <button type="button" className="secondary-button" disabled={busy || Boolean(conflict)} onClick={() => void replied()}>I replied</button>}
      <span role="status">{copied}</span>
    </div>
    {turnError && <p role="alert">{turnError}</p>}
  </section>
}
