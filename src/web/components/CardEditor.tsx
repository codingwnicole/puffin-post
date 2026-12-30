import { confirmAction } from '../lib/confirm'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useNativeDialog } from '../lib/dialog'
import { api, clearDraftLocal, restoreDraftLocal, saveDraftLocal } from '../lib/api'
import { IMAGE_ACCEPT, PORTRAIT_HINT } from '../lib/uploads'
import { cardPieces } from '../../shared/character-site'
import { CARD_SYMBOLS, SYMBOL_FONT, type CardSymbol } from '../../shared/card-symbols'
import TradingCard, { THEMES, normalizeCard, type CardProfile, type CardStats, type ThemeId } from './TradingCard'

type Character = { id: string; name: string; color: string | null; state: string; notes: string | null; iconObjectKey: string | null; portraitObjectKey: string | null; card?: CardProfile | null }

function CardEditor({ row, stats, portrait, upload, close, saved }: { row: Character; stats: CardStats; portrait: string | null; upload: (file: File) => Promise<void>; close: () => void; saved: () => Promise<void> }) {
  const draftKey = `card:${row.id}`
  const [draft, setDraft] = useState<CardProfile>(() => { const start = normalizeCard(row.card); try { const saved = restoreDraftLocal(draftKey); return saved ? normalizeCard(JSON.parse(saved) as Partial<CardProfile>) : start } catch { return start } })
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  const [portraitBusy, setPortraitBusy] = useState(false)
  const set = <K extends keyof CardProfile>(key: K, value: CardProfile[K]) => setDraft(current => ({ ...current, [key]: value }))
  // Escape and Cancel used to drop every unsaved edit silently. Ask first when the card changed.
  const [initial] = useState(() => JSON.stringify(normalizeCard(row.card)))
  const dirty = JSON.stringify(draft) !== initial
  const dialogRef = useRef<HTMLDialogElement>(null)
  useNativeDialog(dialogRef)
  const finishClose = () => { dialogRef.current?.close(); close() }
  const requestClose = async () => { if (!dirty || await confirmAction(`Discard your unsaved changes to ${row.name}'s card?`, 'Discard changes')) { clearDraftLocal(draftKey); finishClose() } }
  useEffect(() => { saveDraftLocal(draftKey, JSON.stringify(draft)) }, [draftKey, draft])
  const lookupSong = async (url: string) => { try { const r = await api<{song:string;artist:string}>('/characters/song-lookup?url=' + encodeURIComponent(url)); if (r.song) { set('song', r.song.slice(0, 60)); set('artist', (r.artist || '').slice(0, 60)) } } catch { /* keep whatever the user pasted */ } }
  return <dialog ref={dialogRef} className="rd-dialog rd-card-editor-dialog" aria-labelledby="card-editor-title" onCancel={event => { event.preventDefault(); void requestClose() }}>
    <form className="rd-card-editor" onSubmit={async event => { event.preventDefault(); try { setSaving(true); setError(''); await api('/characters/' + row.id + '/card', 'PUT', { ...draft, facts: draft.facts.map(fact => fact.trim()).filter(Boolean), tracklist: draft.tracklist.map(song => song.trim()).filter(Boolean).slice(0, 10) }); clearDraftLocal(draftKey); await saved(); finishClose() } catch (problem) { setError((problem as Error).message) } finally { setSaving(false) } }}>
      <div className="rd-card-editor-main">
        <div className="rd-dialog-heading"><div><h2 id="card-editor-title">{row.name}'s character card</h2><p>Keep the character icon separate. Card portraits can be larger, and GIFs stay animated.</p></div><button type="button" className="secondary-button" onClick={requestClose}>Close</button></div>
        <section className="rd-editor-panel">
          <fieldset className="card-theme-picker"><legend>Card theme</legend>{(Object.keys(THEMES) as ThemeId[]).map(id => <label key={id} style={{ '--swatch': `linear-gradient(135deg, ${THEMES[id].bg[0]}, ${THEMES[id].foil[1]})` } as CSSProperties}><input type="radio" name="theme" value={id} checked={draft.theme === id} onChange={() => set('theme', id)} /><span>{THEMES[id].label}<small>{THEMES[id].group}</small></span></label>)}</fieldset>
          <fieldset className="card-symbol-picker"><legend>Symbol by the name</legend>{(Object.keys(CARD_SYMBOLS) as CardSymbol[]).map(key => <label key={key} title={CARD_SYMBOLS[key].label}><input type="radio" name="symbol" value={key} checked={(draft.symbol ?? 'none') === key} onChange={() => set('symbol', key)} aria-label={CARD_SYMBOLS[key].label} /><span aria-hidden="true" style={{ fontFamily: SYMBOL_FONT }}>{CARD_SYMBOLS[key].glyph || 'None'}</span></label>)}</fieldset>
          <label className="icon-picker">{portraitBusy ? 'Uploading.' : portrait ? 'Replace portrait' : 'Upload portrait'}<input type="file" accept={IMAGE_ACCEPT} aria-describedby="portrait-hint" disabled={saving || portraitBusy} onChange={event => { const file = event.currentTarget.files?.[0]; if (file) { setPortraitBusy(true); void upload(file).catch(problem => setError((problem as Error).message)).finally(() => setPortraitBusy(false)) } }} /></label><p className="field-help" id="portrait-hint">{PORTRAIT_HINT} This image is separate from your character's icon.</p>
          <label>Name on card<input value={draft.nickname} maxLength={60} onChange={event => set('nickname', event.target.value)} /></label>
          <label>Quote<textarea value={draft.quote} maxLength={160} rows={3} onChange={event => set('quote', event.target.value)} /></label>
          <div className="card-editor-row"><label>Theme song<input value={draft.song} maxLength={60} onChange={event => set('song', event.target.value)} onBlur={event => { const url = event.currentTarget.value.trim(); if (/^https?:\/\//.test(url)) void lookupSong(url) }} onPaste={event => { const text = event.clipboardData.getData('text').trim(); if (/^https?:\/\//.test(text)) { event.preventDefault(); void lookupSong(text) } }} /><span className="field-help">Paste a Spotify, YouTube, or Apple Music link to fill both fields.</span></label><label>Artist<input value={draft.artist} maxLength={60} onChange={event => set('artist', event.target.value)} /></label></div>
          <p className="field-help">Age, likes, fun facts, playlists and the rest go on their mini site.</p>
        </section>
        {error && <p role="alert">{error}</p>}
        <div className="rd-editor-actions"><button className="rd-button-primary" disabled={saving}>{saving ? 'Saving.' : 'Save card'}</button><button type="button" className="secondary-button" onClick={requestClose}>Cancel</button><button type="button" className="text-button danger-text" disabled={saving} onClick={async () => { if (!await confirmAction(`Delete ${row.name}'s card? The character stays.${cardPieces(draft, 'other').length || draft.boardUrl ? ' Everything written on the card goes, with the playlist, tracks and Pinterest board their mini site shows.' : ' Only the card is removed.'}`, 'Delete card')) return; try { setSaving(true); await api('/characters/' + row.id + '/card', 'DELETE'); clearDraftLocal(draftKey); await saved(); finishClose() } catch (problem) { setError((problem as Error).message) } finally { setSaving(false) } }}>Delete card</button></div>
      </div>
      <aside className="rd-editor-preview"><TradingCard name={row.name} color={row.color} profile={draft} stats={stats} portrait={portrait} /><p className="field-help">Tap the card to flip it. Thread stats fill in on their own.</p></aside>
    </form>
  </dialog>
}

export default CardEditor
