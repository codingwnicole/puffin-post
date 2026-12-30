import { useEffect, useState, type FormEvent } from 'react'
import { api, clearDraftLocal, restoreDraftJson, saveDraftLocal } from '../lib/api'
import { normalizeCard, type CardProfile } from './TradingCard'

type Typed = { playlistUrl: string; tracks: string; boardUrl: string }
const typedFrom = (card: CardProfile): Typed => ({ playlistUrl: card.playlistUrl, tracks: card.tracklist.join('\n'), boardUrl: card.boardUrl })

/** The playlist and tracks, or the Pinterest board. They are stored with the trading card, outside the site's draft, so they have a Save of their own. */
export default function CardDetails({ id, card, show, onSaved }: { id: string; card: CardProfile; show: 'music' | 'board'; onSaved: (card: CardProfile) => void }) {
  const key = `card-${show}:${id}`, stored = JSON.stringify(typedFrom(card))
  const [typed, setTyped] = useState<Typed>(() => restoreDraftJson<Typed>(key) ?? typedFrom(card))
  const [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [problem, setProblem] = useState('')
  const dirty = JSON.stringify(typed) !== stored
  useEffect(() => { if (dirty) saveDraftLocal(key, JSON.stringify(typed)); else clearDraftLocal(key) }, [key, dirty, typed])
  const change = (next: Partial<Typed>) => { setTyped({ ...typed, ...next }); setSaid(''); setProblem('') }

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setProblem('')
    try {
      // The rest of the card is taken as it is now: it may have been edited since this page opened.
      const now = normalizeCard((await api<{ character: { card: Partial<CardProfile> | null } }>(`/character-profiles/${id}`)).character.card)
      const mine = show === 'board' ? { boardUrl: typed.boardUrl.trim() } : { playlistUrl: typed.playlistUrl.trim(), tracklist: typed.tracks.split('\n').map(track => track.trim()).filter(Boolean) }
      const next = normalizeCard(await api<CardProfile>(`/characters/${id}/card`, 'PUT', { ...now, ...mine }))
      clearDraftLocal(key); setTyped(typedFrom(next)); onSaved(next); setSaid('Saved.')
    } catch (failed) { setProblem((failed as Error).message) } finally { setBusy(false) }
  }

  const address = { inputMode: 'url', autoCapitalize: 'none', autoComplete: 'off', spellCheck: false, maxLength: 500 } as const
  return <form className="rd-site-form" onSubmit={event => void save(event)}>
    {show === 'board'
      ? <label className="rd-site-field">Pinterest board<input {...address} value={typed.boardUrl} onChange={event => change({ boardUrl: event.target.value })} /><span className="field-help">A pin.it link or the board’s address.</span></label>
      : <><label className="rd-site-field">Playlist link<input {...address} value={typed.playlistUrl} onChange={event => change({ playlistUrl: event.target.value })} /><span className="field-help">Spotify, YouTube, YouTube Music or Apple Music.</span></label>
        <label className="rd-site-field">Track list<textarea rows={5} value={typed.tracks} onChange={event => change({ tracks: event.target.value.split('\n').slice(0, 10).join('\n') })} /><span className="field-help">One song per line, up to 10.</span></label></>}
    {problem && <p role="alert">{problem}</p>}
    <button type="submit" className="secondary-button" disabled={busy || !dirty}>{busy ? 'Saving…' : show === 'board' ? 'Save board' : 'Save music'}</button>
    <p className="field-help" role="status">{said || (dirty ? 'Not saved yet.' : 'This has its own Save, apart from Publish. On a live page it shows right away.')}</p>
  </form>
}
