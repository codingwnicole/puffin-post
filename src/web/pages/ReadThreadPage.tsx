import { useEffect, useState } from 'react'
import { keepsakeHtml, type ThreadPost } from '../../shared/keepsake'
import ThreadTitle from '../components/ThreadTitle'
import { api } from '../lib/api'

type Thread = { title: string; characterName: string; posts: ThreadPost[]; gaps: boolean }
const GAP = "Some posts here couldn't be read."

// Built and saved on this device; the file is never sent anywhere.
function download(thread: Thread) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([keepsakeHtml(thread)], { type: 'text/html' }))
  link.download = `${thread.title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 100)}.html`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/** Detail page: one thread, both writers, read from Tumblr each time. Plain api(), so nothing is cached. */
export default function ReadThreadPage({ id }: { id: string }) {
  const [thread, setThread] = useState<Thread | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    api<Thread>(`/branches/${encodeURIComponent(id)}/thread`).then(next => { if (active) setThread(next) }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [id, attempt])
  return <section className="rd-read" aria-labelledby="read-title">
    <a className="rd-read-back" href="#dashboard">Back to Home</a>
    <h1 className="page-heading" id="read-title">{thread ? <ThreadTitle title={thread.title} /> : 'Read it through'}</h1>
    {error ? <><p role="alert">{error}</p><button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button></>
      : !thread ? <><p role="status">Reading the thread from Tumblr…</p><div className="skeletons" aria-hidden="true">{[0, 1, 2].map(row => <div key={row} className="skeleton-row"><div className="skeleton-lines"><div className="skeleton-line" /><div className="skeleton-line skeleton-line-short" /></div></div>)}</div></> : <>
        <p className="field-help">Read from Tumblr just now. Nothing here is saved.</p>
        {thread.posts.some(post => post.mine && (post.own ?? post.text)) && <div className="rd-read-keep">
          <button type="button" aria-describedby="keep-help" onClick={() => download(thread)}>Download my replies</button>
          <p id="keep-help" className="field-help">Your replies in full, with links to your partner's.</p>
        </div>}
        <ol>{thread.posts.map((post, index) => <li key={index}>
          {post.gapBefore && <p className="field-help">{GAP}</p>}
          <article>
            <h2>{post.url ? <a href={post.url} target="_blank" rel="noopener noreferrer">{post.blog}</a> : post.blog ?? 'Deleted blog'}</h2>
            {post.text ? <p className="preserve-lines">{post.text}</p>
              : <p>No words in this post.{post.url && <> <a href={post.url} target="_blank" rel="noopener noreferrer">Open it on Tumblr.</a></>}</p>}
          </article>
        </li>)}</ol>
        {thread.gaps && !thread.posts.some(post => post.gapBefore) && <p className="field-help">{GAP}</p>}
      </>}
  </section>
}
