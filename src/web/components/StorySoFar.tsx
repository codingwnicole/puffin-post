import { useRef, useState } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import { api, clearDraftLocal, restoreDraftLocal, saveDraftLocal } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { spokenTitle } from '../../shared/thread-title'

/** The story so far on a thread card: the AI summary where that is switched on, otherwise the writer's own note. Nothing when both are empty. */
export function StoryLine({ branch }: { branch: InboxBranch }) {
  const text = branch.summaryCard || branch.summaryBody || branch.userRecap
  if (!text) return null
  const source = !branch.summaryCard && !branch.summaryBody ? 'Your note' : !branch.summaryEditedAt ? 'Written by AI' : branch.summaryBehind ? 'New post since your edit' : 'Your version'
  return <div className="rd-story-line"><span className="branch-meta">Story so far · {source}</span><p>{text}</p></div>
}

/** The full summary in thread details, with everything the writer can do to it. */
export default function StorySoFar({ branch, status, onChange }: { branch: InboxBranch; status: string; onChange: () => Promise<void> }) {
  const draftKey = `story-${branch.id}`
  const [draft, setDraft] = useState<{ card: string; body: string } | null>(() => { try { return JSON.parse(restoreDraftLocal(draftKey) ?? 'null') } catch { return null } })
  const [busy, setBusy] = useState<'' | 'saving' | 'writing' | 'removing'>('')
  const [error, setError] = useState('')
  const wasEditing = useRef(false) // sends focus back to Edit when the form closes
  const hasText = Boolean(branch.summaryCard || branch.summaryBody), edited = Boolean(branch.summaryEditedAt), on = Boolean(branch.summariesOn)
  // Nothing to sum up until someone replies.
  if (!hasText && !draft && (!on || branch.rootBlogId === 'manual' || !branch.lastPoster || status === 'archived')) return null

  const type = (next: { card: string; body: string }) => { wasEditing.current = true; setDraft(next); saveDraftLocal(draftKey, JSON.stringify(next)) }
  const stopEditing = () => { setDraft(null); clearDraftLocal(draftKey) }
  const cancel = async () => {
    const changed = draft && (draft.card !== (branch.summaryCard ?? '') || draft.body !== (branch.summaryBody ?? ''))
    if (!changed || await confirmAction('Discard your changes to this summary?', 'Discard changes')) stopEditing()
  }
  async function send(kind: 'saving' | 'writing' | 'removing', method: string, body?: unknown) {
    setBusy(kind); setError('')
    let ok = true
    try { await api(`/branches/${branch.id}/summary`, method, body) } catch (problem) { ok = false; setError((problem as Error).message) }
    await onChange().catch(() => {}) // a failed rewrite still changes the row
    if (ok && kind === 'saving') stopEditing()
    setBusy('')
  }
  const write = async (fresh: boolean) => {
    if (edited && !await confirmAction(fresh ? 'Replace your version with a new one written from the first post?' : 'Let AI rewrite your version to add the new post? Automatic updates will start again for this thread.', fresh ? 'Replace summary' : 'Rewrite summary')) return
    await send('writing', 'POST', { fresh })
  }
  const button = (label: string, onClick: () => void, focus = false) => <button type="button" autoFocus={focus} className="secondary-button" disabled={busy !== ''} onClick={onClick}>{label}</button>
  return <section className="rd-story" aria-labelledby={`story-title-${branch.id}`}>
    <h3 id={`story-title-${branch.id}`}>Story so far</h3>
    {draft ? <form onSubmit={event => { event.preventDefault(); void send('saving', 'PUT', draft) }}>
      <label>Line on the card<textarea autoFocus rows={3} maxLength={300} value={draft.card} onChange={event => type({ ...draft, card: event.target.value })} /></label>
      <label>Full summary<textarea required rows={9} maxLength={5000} value={draft.body} onChange={event => type({ ...draft, body: event.target.value })} /></label>
      <p className="field-help">Once you save, automatic updates won't change it.</p>
      <div className="rd-story-actions"><button type="submit" disabled={busy !== ''}>{busy === 'saving' ? 'Saving...' : 'Save summary'}</button>{button('Cancel', () => void cancel())}</div>
    </form> : <>
      {hasText && <>
        <p className="preserve-lines branch-excerpt">{branch.summaryBody || branch.summaryCard}</p>
        <p className="field-help">{edited ? "You edited this, so automatic updates won't change it." : 'Written by an AI model from the posts. It can miss things or get them wrong.'}</p>
        {!!branch.summaryGaps && <p className="field-help">Some posts couldn't be read (deleted, private or cut off by Tumblr), so parts of the story may be missing.</p>}
        {!!branch.summaryBehind && <p className="field-help">{edited ? 'A new post has come in since your edit.' : "The newest post isn't in here yet."}</p>}
      </>}
      {!hasText && <p className="field-help">{branch.summaryOff ? 'Off for this thread.' : "Not written yet. It's done in the background, a few threads at a time."}</p>}
      {!!branch.summaryFailed && <p className="field-help">The last try failed. We will try again in the background.</p>}
      <div className="rd-story-actions">
        {on && (hasText ? <>{!!branch.summaryBehind && button('Add the new post', () => void write(false))}{button('Write it again', () => void write(true))}</> : button(branch.summaryOff ? 'Write a summary' : 'Write it now', () => void write(true)))}
        {hasText && <>{button('Edit', () => type({ card: branch.summaryCard ?? '', body: branch.summaryBody ?? '' }), wasEditing.current)}
          {button('Remove', async () => { if (await confirmAction(`Remove the summary of ${spokenTitle(branch.title)}? None will be written for this thread until you ask.`, 'Remove summary')) await send('removing', 'DELETE') })}</>}
      </div>
    </>}
    <p className="field-help" role="status">{busy === 'writing' ? 'Reading the posts and writing. This can take a minute.' : ''}</p>
    {error && <p role="alert">{error}</p>}
  </section>
}

type Group = { id: string; name: string; summariesOff?: number }
/** The Settings block. Shown only where the site can write summaries. */
export function StorySettings({ on, groups, onChange, setGroups }: { on: boolean; groups: Group[]; onChange: () => Promise<void>; setGroups: (groups: Group[]) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(work: () => Promise<unknown>) {
    setBusy(true); setError('')
    try { await work() } catch (problem) { setError((problem as Error).message) } finally { setBusy(false) }
  }
  const toggle = async () => {
    if (on && !await confirmAction('Turn summaries off? The automatic ones are deleted. The ones you edited stay.', 'Turn off summaries')) return
    await save(async () => { await api('/settings/summaries', 'PUT', { on: !on }); await onChange() })
  }
  return <section className="tracking-card rd-story-settings" aria-labelledby="story-settings-title"><h2 id="story-settings-title">Story so far (AI summaries)</h2>
    <p>This feature uses AI. It is optional and off until you turn it on here. While it is off, none of your threads are sent to the AI model.</p>
    <p>If you turn it on, each Tumblr thread gets a short summary that updates when someone posts, so you can pick it up without rereading.</p>
    <h3>What happens to the writing</h3>
    <ul>
      <li><strong>What is sent:</strong> the text of your tracked Tumblr threads and the blog names on each post. That includes your partners' posts. Your notes and drafts are not sent.</li>
      <li><strong>Where it goes:</strong> to an AI model called Gemma. Google made it, but it runs on servers at Cloudflare, the company that already hosts this site.</li>
      <li><strong>Training:</strong> we don't train AI on anyone's writing. Cloudflare says it doesn't either, in its <a href="https://developers.cloudflare.com/workers-ai/platform/data-usage/" target="_blank" rel="noreferrer">Workers AI data policy</a>.</li>
      <li><strong>What is kept:</strong> we save the summary, and not the text we sent to get it. Cloudflare says it doesn't keep that text once the summary is written, unless the law or its own agreements require it.</li>
    </ul>
    <h3>Before you decide</h3>
    <ul>
      <li>Your partners haven't agreed to this, and we don't tell them. Please ask them first. You can leave out any RP once summaries are on.</li>
      <li>Gemma already existed before this site used it. Google trained it on a large collection that includes public web pages.</li>
      <li>We are relying on Cloudflare's published policy. We can't inspect its servers ourselves.</li>
      <li>Summaries can miss things or get them wrong. You can edit or remove any of them, or turn this off at any time.</li>
    </ul>
    <label className="rd-check"><input type="checkbox" checked={on} disabled={busy} onChange={() => void toggle()} />Use AI to write summaries of my threads</label>
    {on && groups.length > 0 && <fieldset><legend>RPs to include</legend>{groups.map(group => <label key={group.id} className="rd-check"><input type="checkbox" checked={!group.summariesOff} disabled={busy} onChange={() => void save(async () => { await api(`/rp-groups/${group.id}/summaries`, 'PUT', { on: Boolean(group.summariesOff) }); setGroups(groups.map(each => each.id === group.id ? { ...each, summariesOff: group.summariesOff ? 0 : 1 } : each)) })} />{group.name}</label>)}</fieldset>}
    {error && <p role="alert">{error}</p>}
  </section>
}
