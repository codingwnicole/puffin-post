import { confirmAction } from '../lib/confirm'
import { useEffect, useState } from 'react'
import type { Starter } from '../../db/repositories/starters'
import type { InboxBranch } from '../../db/repositories/branches'
import { api, clearDraftLocal, restoreDraftLocal, saveDraftLocal, staleGet, type TrackingOptions } from '../lib/api'
import { toast, undoStarterArchive } from '../lib/toast'
import ThreadTitle from '../components/ThreadTitle'
import { usePreviews } from '../lib/previews'
import StarterBranches from '../components/StarterBranches'

const NO_BRANCHES: InboxBranch[] = []
export default function StarterPage({ id }: { id:string }) {
  const [detail,setDetail] = useState<{ starter:Starter; branches:InboxBranch[] }>()
  const [options,setOptions] = useState<TrackingOptions>({ characters:[],partners:[] }), [error,setError] = useState('')
  const [premise,setPremise] = useState(''), [premiseBusy,setPremiseBusy] = useState(false), [premiseSaved,setPremiseSaved] = useState(false)
  const [colors,setColors] = useState<{ id:string; color:string | null }[]>([])
  useEffect(() => { let active = true; staleGet<typeof colors>('/characters').then(next => { if (active && Array.isArray(next)) setColors(next) }).catch(() => undefined); return () => { active = false } },[])
  usePreviews(detail?.branches ?? NO_BRANCHES, update => setDetail(current => current && { ...current, branches: current.branches.map(update) }))
  async function reload() { setDetail(await api(`/starters/${encodeURIComponent(id)}`)) }
  useEffect(() => {
    setDetail(undefined); setError(''); setPremise(''); setPremiseSaved(false)
    Promise.all([api<{ starter:Starter; branches:InboxBranch[] }>(`/starters/${encodeURIComponent(id)}`),api<TrackingOptions>('/starters/options')])
      .then(([detail,options]) => {
        setDetail(detail); setOptions(options)
        const kept = restoreDraftLocal(`premise:${id}`)
        const saved = detail.starter.premise || detail.starter.description || ''
        setPremise(kept !== null && kept !== saved ? kept : saved)
      }).catch(e => setError(e.message))
  },[id])
  async function savePremise() {
    try {
      setPremiseBusy(true); setError('')
      await api(`/starters/${id}/premise`, 'PATCH', { premise })
      clearDraftLocal(`premise:${id}`)
      setDetail(current => current ? { ...current, starter:{ ...current.starter, premise, description:premise } } : current)
      setPremiseSaved(true); window.setTimeout(() => setPremiseSaved(false), 2500)
    } catch (problem) { setError((problem as Error).message) } finally { setPremiseBusy(false) }
  }
  const [archiveBusy,setArchiveBusy] = useState(false)
  // archive and finish both archive the thread; finish also files it under Finished. Restore undoes either.
  async function setArchive(action: 'archive' | 'finish' | 'restore') {
    const starter = detail?.starter
    if (!starter) return
    const before = { archived: starter.archived, finishedAt: starter.finishedAt }
    const now = new Date().toISOString()
    setError('')
    // Optimistic: flip the state now so the buttons, the status note, and the inbox all
    // update instantly. A background revalidate confirms it; a failed write rolls back and surfaces an alert.
    setDetail(current => current ? { ...current, starter: { ...current.starter, archived: action === 'restore' ? 0 : 1, finishedAt: action === 'finish' ? now : null } } : current)
    setArchiveBusy(true)
    try {
      await api(`/starters/${id}/${action}`, 'POST')
      if (action !== 'restore') toast(`${action === 'finish' ? 'Finished' : 'Archived'} “${starter.title}”.`, undoStarterArchive(id))
      await reload()
    } catch (problem) {
      setDetail(current => current ? { ...current, starter: { ...current.starter, ...before } } : current)
      setError((problem as Error).message)
    } finally { setArchiveBusy(false) }
  }
  const latestReply = detail?.branches.reduce<InboxBranch | undefined>((latest, branch) => (!latest || (branch.lastActivityAt ?? '').localeCompare(latest.lastActivityAt ?? '') > 0) ? branch : latest, undefined)
  return <section aria-labelledby="starter-title"><a href="#dashboard">Back to Home</a>
    <h1 className="page-heading" id="starter-title" style={{ viewTransitionName: `starter-${id}` }}>{detail ? <ThreadTitle title={detail.starter.title} /> : 'Thread'}</h1>
    {error && <p role="alert">{error}</p>}
    {detail && <><div className="actions starter-actions"><p className="starter-character">Character: <strong>{options.characters.find(c => c.id === detail.starter.characterId)?.name ?? 'none'}</strong></p>
      {detail.starter.rootBlogId !== 'manual' && <a className="button secondary-button" href={detail.starter.postUrl} target="_blank" rel="noreferrer noopener">Open on Tumblr</a>}
      {!detail.starter.archived && <button className="secondary-button" onClick={() => void setArchive('finish')} disabled={premiseBusy || archiveBusy}>Mark finished</button>}
      <button className="secondary-button" onClick={() => void setArchive(detail.starter.archived ? 'restore' : 'archive')} disabled={premiseBusy || archiveBusy}>{detail.starter.archived ? 'Restore thread' : 'Archive thread'}</button>
      <button className="danger-button" onClick={async()=>{if(!await confirmAction(`Permanently delete “${detail.starter.title}” and every reply in it? This cannot be undone. To take it off your dashboard only, archive it instead.`,'Delete thread'))return;try{await api(`/starters/${id}`,'DELETE');window.location.hash='dashboard'}catch(problem){setError((problem as Error).message)}}}>Delete thread</button></div>
      {Boolean(detail.starter.archived) && <p className="field-help" role="status">{detail.starter.finishedAt ? 'This thread is finished. It lives in your Finished threads, out of counts and reminders, until you restore it.' : <>This thread is archived. It stays out of active counts and reminders; Tumblr updates continue to save here until you restore it.</>}</p>}
      {Boolean(detail.starter.finishedAt) && detail.starter.rootBlogId !== 'manual' && <div className="actions">{detail.branches.map(branch => <a key={branch.id} className="button secondary-button" href={`#read/${branch.id}`}>Read it through{detail.branches.length > 1 && branch.partnerLabel ? ` with ${branch.partnerLabel}` : ''}</a>)}</div>}
      <div className="tracking-card starter-premise"><label className="starter-premise-label" htmlFor="scene-summary">Premise</label><textarea id="scene-summary" rows={5} value={premise} onChange={e=>{ setPremise(e.target.value); saveDraftLocal(`premise:${id}`, e.target.value) }} aria-describedby="premise-help"></textarea><p id="premise-help" className="field-help">What is this thread about? Write it in your own words. Tumblr updates never change it.</p><div className="actions"><button onClick={savePremise} disabled={premiseBusy || premise === (detail.starter.premise || detail.starter.description || '')}>{premiseBusy ? 'Saving…' : 'Save premise'}</button>{premiseSaved && <span role="status">Premise saved</span>}</div></div>
      {detail.starter.rootBlogId !== 'manual' && <div className="tracking-card starter-latest"><p className="eyebrow">{latestReply && !latestReply.latestPostId ? 'Opening post' : 'Latest reply'} · from Tumblr</p>{latestReply?.lastActivityAt ? <div className="space-y-2"><p className="preserve-lines">{latestReply.latestPostId ? 'Last activity' : 'Posted'} {new Date(latestReply.lastActivityAt).toLocaleString()}{latestReply.lastPoster ? ` · by ${latestReply.lastPoster}` : ''}</p>{latestReply.latestReplyExcerpt ? <p className="preserve-lines">{latestReply.latestReplyExcerpt}</p> : null}</div> : <p className="field-help">No Tumblr reply captured for this thread yet.</p>}</div>}
      <StarterBranches starterId={id} branches={detail.branches} options={options} reload={reload} color={colors.find(c => c.id === detail.starter.characterId)?.color} /></>}
  </section>
}
