import { confirmAction } from '../lib/confirm'
import { useEffect, useRef, useState } from 'react'
import { useNativeDialog } from '../lib/dialog'
import { api, apiUpload } from '../lib/api'
import { cardPreviewBlob } from './TradingCard'
import { statsCardBlob } from '../lib/stats-card'
import MiniSiteLink from './MiniSiteLink'

type ShareSettings = { slug: string; style: 'card' | 'stats'; showMoodboard: boolean; moodboardManagedByProfile: boolean; showPlaylist: boolean; showStats: boolean; indexable: boolean; hasPreview: boolean; url: string; miniSite?: boolean } | null // miniSite: the link opens one
type Character = { id: string; name: string; state: string; iconObjectKey: string | null }
type Counts = { total: number; mine: number; theirs: number }

async function uploadPreview(characterId: string, blob: Blob) {
  const form = new FormData()
  form.append('image', new File([blob], 'preview.png', { type: 'image/png' }))
  await apiUpload(`/characters/${characterId}/share/preview`, form)
}

export default function SharePanel({ character, counts, cardRef, close, onChanged }: {
  character: Character
  counts: Counts
  cardRef: React.RefObject<Element | null>
  close: () => void
  onChanged?: () => void
}) {
  const [share, setShare] = useState<ShareSettings | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')

  const [style, setStyle] = useState<'card' | 'stats'>('card')
  const [indexable, setIndexable] = useState(false)
  const [showMoodboard, setShowMoodboard] = useState(true)
  const [showPlaylist, setShowPlaylist] = useState(true)
  const [showStats, setShowStats] = useState(true)
  const dialogRef = useRef<HTMLDialogElement>(null)
  useNativeDialog(dialogRef)
  const dismiss = () => { dialogRef.current?.close(); close() }

  useEffect(() => {
    let active = true
    api<ShareSettings>(`/characters/${character.id}/share`).then(data => {
      if (!active) return
      setShare(data)
      if (data) { setStyle(data.style); setIndexable(Boolean(data.indexable)); setShowMoodboard(Boolean(data.showMoodboard)); setShowPlaylist(Boolean(data.showPlaylist)); setShowStats(Boolean(data.showStats)) }
    }).catch(problem => { if (active) setError((problem as Error).message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [character.id])

  const renderAndUploadPreview = async (currentStyle: 'card' | 'stats', currentShowStats: boolean) => {
    const blob = currentStyle === 'card' && cardRef.current
      ? await cardPreviewBlob(cardRef.current)
      : await statsCardBlob(character, currentShowStats ? counts : { total: 0, mine: 0, theirs: 0 })
    await uploadPreview(character.id, blob)
  }

  // Card edits deliberately clear an old social-preview PNG. Rebuild it from the live card when
  // the owner next opens Share, including older cards that were created before this system existed.
  useEffect(() => {
    if (loading || saving || !share || share.hasPreview || !cardRef.current) return
    void renderAndUploadPreview(share.style, share.showStats).then(() => {
      setShare(current => current ? { ...current, hasPreview: true } : current)
    }).catch(problem => setError((problem as Error).message))
  }, [loading, saving, share?.slug, share?.hasPreview, cardRef])

  const save = async () => {
    setSaving(true); setError('')
    try {
      const body = { style, showMoodboard, showPlaylist, showStats, indexable }
      const result = await api<NonNullable<ShareSettings>>(`/characters/${character.id}/share`, 'PUT', body)
      setShare(current => ({ ...result, miniSite: current?.miniSite }))
      setShowMoodboard(result.showMoodboard)
      await renderAndUploadPreview(style, showStats)
      setShare(current => current ? { ...current, hasPreview: true } : current)
      onChanged?.()
    } catch (problem) { setError((problem as Error).message) }
    finally { setSaving(false) }
  }

  const toggleSharing = async () => {
    if (share) {
      if (!await confirmAction(`Turn off sharing for ${character.name}? The share link${share.miniSite ? ' and every page of the mini site' : ''} will stop working.${share.miniSite ? ' Your pages are kept, and publishing them again makes a new link.' : ''}`, 'Turn off sharing')) return
      setSaving(true); setError('')
      try { await api(`/characters/${character.id}/share`, 'DELETE'); setShare(null); onChanged?.() }
      catch (problem) { setError((problem as Error).message) }
      finally { setSaving(false) }
    } else {
      await save()
    }
  }

  const rotateSlug = async () => {
    if (!await confirmAction(`Make a new link for ${character.name}? The old link will stop working.`, 'Make new link')) return
    setSaving(true); setError('')
    try {
      const result = await api<{ slug: string; url: string }>(`/characters/${character.id}/share/rotate`, 'POST')
      setShare(prev => prev ? { ...prev, slug: result.slug, url: result.url } : prev)
    } catch (problem) { setError((problem as Error).message) }
    finally { setSaving(false) }
  }

  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 2000) } catch { /* clipboard may not be available */ }
  }

  const origin = share?.url ? new URL(share.url).origin : 'https://rpthreadbuddy.app'
  const slug = share?.slug ?? ''
  const pageUrl = `${origin}/c/${slug}`

  const snippets = share ? [
    { label: 'Link', value: pageUrl, hint: 'Paste anywhere. Discord, Tumblr and iMessage show a preview picture.' },
    { label: 'Image + link (HTML)', value: `<a href="${pageUrl}"><img src="${pageUrl}/card.png" alt="${character.name} on RP Thread Buddy" width="440"></a>`, hint: 'Tumblr posts (HTML editor), Tumblr bio or theme, carrd Image or Embed element, AO3 and most sites. Tumblr copies the picture into the post, so it won\'t update later.' },
    { label: 'BBCode', value: `[url=${pageUrl}][img]${pageUrl}/card.png[/img][/url]`, hint: 'Forums like JCink and ProBoards.' },
    { label: 'Markdown', value: `[![${character.name}](${pageUrl}/card.png)](${pageUrl})`, hint: 'Reddit, Notion, GitHub and other Markdown editors.' },
    { label: 'Interactive card (iframe)', value: style === 'card'
      ? `<iframe src="${pageUrl}/embed" width="340" height="480" style="border:0" title="${character.name} on RP Thread Buddy" loading="lazy"></iframe>`
      : `<iframe src="${pageUrl}/embed" width="480" height="260" style="border:0" title="${character.name} on RP Thread Buddy" loading="lazy"></iframe>`,
      hint: 'Flippable card for carrd (Embed element, Pro plan), personal websites and custom Tumblr themes. Doesn\'t work in Tumblr posts or Discord; use the link or image there.' },
  ] : []

  return <dialog ref={dialogRef} className="modal-overlay rd-dialog rd-share-dialog" aria-labelledby="share-panel-title" onCancel={event => { event.preventDefault(); dismiss() }} onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
    <div className="modal-card share-panel rd-share-panel">
      <h2 id="share-panel-title">Share {character.name}</h2>
      {loading ? <p>Loading…</p> : <>
        <label className="share-toggle">
          <input type="checkbox" checked={!!share} onChange={toggleSharing} disabled={saving} />
          Share this character publicly
        </label>
        <p className="rd-site-invite"><MiniSiteLink characterId={character.id} /><span>A look and little pages of their own. Their card links to it once you publish.</span></p>

        {share && <>
          <fieldset className="share-style">
            <legend>Style</legend>
            <label><input type="radio" name="share-style" value="card" checked={style === 'card'} onChange={() => setStyle('card')} /> Character card</label>
            <label><input type="radio" name="share-style" value="stats" checked={style === 'stats'} onChange={() => setStyle('stats')} /> Simple card (icon, name, stats)</label>
          </fieldset>

          <fieldset className="share-options">
            <legend>Options</legend>
            {share.moodboardManagedByProfile
              ? <a className="rd-studio-moodboard-link" href={`#character-profile/${character.id}`}>Manage pictures on your public page</a>
              : <label><input type="checkbox" checked={showMoodboard} onChange={e => setShowMoodboard(e.target.checked)} disabled={saving} /> Show moodboard</label>}
            <label><input type="checkbox" checked={showPlaylist} onChange={e => setShowPlaylist(e.target.checked)} disabled={saving} /> Show playlist</label>
            <label><input type="checkbox" checked={showStats} onChange={e => setShowStats(e.target.checked)} disabled={saving} /> Show thread stats</label>
            <label><input type="checkbox" checked={indexable} onChange={e => setIndexable(e.target.checked)} /> Let search engines show this page</label>
            <p className="share-hint">Anyone with the link can still open this page when search indexing is off. Changes can take time to appear in search results.</p>
          </fieldset>

          <div className="share-actions">
            <button type="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</button>
            <button type="button" className="text-button" onClick={rotateSlug} disabled={saving}>New link</button>
            <a href={pageUrl} target="_blank" rel="noopener noreferrer">Preview</a>
          </div>

          <section className="rd-share-preview" aria-label="Share preview">
            <div><h3>Public link</h3><p>{share.miniSite ? 'This link opens the mini site. Anyone with it can look around every page.' : 'Anyone with this link can view the character page.'}</p></div>
            <div className="rd-share-link"><input type="url" readOnly value={pageUrl} onFocus={event => event.currentTarget.select()} aria-label="Public character link" /><button type="button" className="secondary-button" onClick={() => copy(pageUrl, 'Public link')}>{copied === 'Public link' ? 'Copied' : 'Copy link'}</button></div>
            {share.hasPreview ? <img src={`${pageUrl}/card.png`} alt={`${character.name}'s public preview image`} /> : <p className="share-hint">Save settings to generate the PNG preview image.</p>}
          </section>

          <section className="share-snippets">
            <h3>Embed snippets</h3>
            {snippets.map(s => <div key={s.label} className="share-snippet">
              <div className="share-snippet-head">
                <strong>{s.label}</strong>
                <button type="button" onClick={() => copy(s.value, s.label)}>{copied === s.label ? 'Copied' : 'Copy'}</button>
              </div>
              <input type="text" readOnly value={s.value} onFocus={e => e.target.select()} />
              <p className="share-hint">{s.hint}</p>
            </div>)}
          </section>
        </>}

        {error && <p className="share-error" role="alert">{error}</p>}
        <button type="button" className="text-button" onClick={dismiss}>Close</button>
      </>}
    </div>
  </dialog>
}
