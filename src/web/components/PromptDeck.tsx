import { confirmAction } from '../lib/confirm'
import { useEffect, useState } from 'react'
import { CATEGORIES, CHARACTER_COUNTS, GENRES, TONES, dailyCard, drawCard, filterCards, type PromptCard, type PromptFilters } from '../lib/prompt-deck'
import { depth, label, optionCounts, relax } from '../lib/tool-filters'
import { api, clearDraftLocal, PARKING_LOT_CHANGED, restoreDraftLocal, saveDraftLocal } from '../lib/api'
import { remix, type Remix } from '../lib/prompt-remix'
import { useWritingItems, type WritingItem } from '../lib/writing-items'
import { FilterSelect } from './FilterSelect'
import { SavedItems } from './SavedItems'
import { spokenTitle } from '../../shared/thread-title'

type Key = 'category' | 'tone' | 'genre' | 'characters'
type PromptPayload = { text: string; category?: string; tone?: string[]; genre?: string[]; characterCount?: '1' | '2' | '3+'; rating?: 'general' | 'mature'; contentWarnings?: string[]; credit?: string }
type Thread = { id: string; title: string; notes: string | null }
const KEYS: Key[] = ['category', 'tone', 'genre', 'characters']
const NAMES_OF: Record<Key, string> = { category: 'kind', tone: 'tone', genre: 'genre', characters: 'characters' }
const DRAFT_KEY = 'prompt-deck-own'

const ownCard = (item: WritingItem<PromptPayload>): PromptCard => ({ id: `own-${item.id}`, text: item.payload.text, category: item.payload.category ?? 'scene-starter', tone: item.payload.tone ?? [], genre: item.payload.genre ?? [], characterCount: item.payload.characterCount ?? '2', rating: item.payload.rating ?? 'general', contentWarnings: item.payload.contentWarnings ?? [], own: true })
const payloadOf = (card: PromptCard): PromptPayload => ({ text: card.text, category: card.category, tone: card.tone, genre: card.genre, characterCount: card.characterCount as PromptPayload['characterCount'], rating: card.rating, contentWarnings: card.contentWarnings, ...(card.sourceBlog ? { credit: `From ${card.sourceBlog} on Tumblr` } : {}) })
const withCredit = (card: PromptCard) => card.sourceBlog ? `${card.text}\n\n(Prompt from ${card.sourceBlog} on Tumblr: ${card.sourceUrl})` : card.text

export function PromptDeck({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<PromptFilters>({ category: '', tone: '', genre: '', characters: '', mature: false, deck: 'built-in' })
  const [card, setCard] = useState<PromptCard | null>(null), [seen, setSeen] = useState<Set<string>>(new Set())
  const [note, setNote] = useState(''), [undo, setUndo] = useState<PromptFilters | null>(null)
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [status, setStatus] = useState('')
  const [threads, setThreads] = useState<Thread[] | null>(null), [threadId, setThreadId] = useState('')
  const [locked, setLocked] = useState<Record<string, string>>({})
  const [ownText, setOwnText] = useState(() => restoreDraftLocal(DRAFT_KEY) ?? '')
  const items = useWritingItems<PromptPayload>('prompt')
  const own = items.of('custom').map(ownCard)
  const count = (next: PromptFilters) => filterCards(next, own).length

  // Thread list for "Add to a thread", fetched once the first prompt is on screen.
  useEffect(() => {
    if (threads !== null || !card) return
    let active = true
    api<{ branches: Thread[] }>('/inbox').then(next => { if (active) setThreads(next.branches) }).catch(problem => { if (active) { setThreads([]); setError((problem as Error).message) } })
    return () => { active = false }
  }, [card, threads])

  const show = (next: PromptCard | null) => { setCard(next); setStatus(''); setError(''); if (next) void items.add('history', payloadOf(next), next.id).catch(() => { /* history is a convenience; a failed write loses nothing */ }) }
  const draw = (next = filters, previous = seen) => {
    const drawn = drawCard(next, previous, card?.id, own)
    setLocked({}); show(drawn.card); setSeen(drawn.seen)
    setNote(previous.size && drawn.seen.size === 1 ? `You've seen all ${count(next)} — reshuffled.` : '')
  }
  // A filter change starts a fresh cycle and redraws a shown card at once, so old output never sits under new filters.
  const change = (key: Key | 'mature' | 'deck', value: string | boolean) => {
    const { filters: next, cleared } = relax({ ...filters, [key]: value }, key, KEYS, count)
    setUndo(cleared.length ? filters : null)
    setFilters(next); setSeen(new Set())
    if (card) draw(next, new Set())
    if (cleared.length) setNote(`Nothing matched, so we cleared ${cleared.map(k => NAMES_OF[k as Key]).join(' and ')}.`)
  }
  async function run(action: string, work: () => Promise<string>) {
    setBusy(action); setError(''); setStatus('')
    try { setStatus(await work()) } catch (problem) { setError((problem as Error).message) } finally { setBusy('') }
  }
  const favorite = card && items.favorite(card.id)
  const toggleFavorite = (shown: PromptCard) => run('favorite', async () => { const saved = items.favorite(shown.id); if (saved) { await items.remove(saved); return 'Removed from favourites.' } await items.add('favorite', payloadOf(shown), shown.id); return 'Saved to favourites.' })
  const saveToNotebook = (shown: PromptCard) => run('notebook', async () => {
    await api('/reply-drafts', 'POST', { title: `Prompt: ${shown.text.slice(0, 80)}${shown.text.length > 80 ? '…' : ''}`, notes: withCredit(shown), purpose: 'starter_idea' })
    window.dispatchEvent(new Event(PARKING_LOT_CHANGED))
    return 'Saved to your Notebook as a thread idea.'
  })
  const addToThread = (shown: PromptCard) => run('thread', async () => {
    const thread = threads?.find(item => item.id === threadId)
    if (!thread) throw new Error('Choose a thread first.')
    const notes = [thread.notes?.trim(), `Prompt idea: ${withCredit(shown)}`].filter(Boolean).join('\n\n')
    await api(`/branches/${thread.id}`, 'PATCH', { notes })
    setThreads(current => current?.map(item => item.id === thread.id ? { ...item, notes } : item) ?? null)
    return `Added to the notes on “${spokenTitle(thread.title)}”.`
  })
  async function addOwn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget), texts = String(form.get('text') ?? '').split('\n').map(line => line.trim()).filter(Boolean)
    const tags = { category: String(form.get('category')), tone: [String(form.get('tone'))], genre: [String(form.get('genre'))], characterCount: String(form.get('characters')) as PromptPayload['characterCount'], rating: form.get('mature') ? 'mature' as const : 'general' as const }
    await run('own', async () => {
      if (!texts.length) throw new Error('Write a prompt first.')
      for (const text of texts) await items.add('custom', { text, ...tags })
      setOwnText(''); clearDraftLocal(DRAFT_KEY)
      return texts.length === 1 ? 'Prompt added to your deck.' : `${texts.length} prompts added to your deck.`
    })
  }

  const total = count(filters)
  const select = (key: Key, text: string, values: string[]) => <FilterSelect label={text} value={filters[key]} options={values.map(value => [value, key === 'characters' ? value : label(value)])} counts={optionCounts(filters, key, values, count)} onChange={value => change(key, value)} />
  const tagSelect = (name: string, text: string, values: string[], initial: string) => <label>{text}<select name={name} defaultValue={initial || values[0]}>{values.map(value => <option key={value} value={value}>{name === 'characters' ? value : label(value)}</option>)}</select></label>
  return <>
    <p className="field-help">Original scene starters, plus community prompts credited to the Tumblr blogs that shared them. They don't assume who your characters are.</p>
    <div className="rd-tool-filters">
      {select('category', 'Kind', CATEGORIES)}{select('tone', 'Tone', TONES)}{select('genre', 'Genre', GENRES)}{select('characters', 'Characters', CHARACTER_COUNTS)}
      <FilterSelect label="Deck" value={filters.deck ?? 'built-in'} any={false} options={[['built-in', 'Built-in prompts'], ['blend', 'Built-in and mine'], ['mine', 'Only mine']]} counts={optionCounts(filters, 'deck', ['built-in', 'blend', 'mine'], count)} onChange={value => change('deck', value)} />
      <label className="rd-check"><input type="checkbox" checked={filters.mature} onChange={event => change('mature', event.target.checked)} />Include mature prompts</label>
    </div>
    <p className="field-help" aria-live="polite">{total} {total === 1 ? 'prompt' : 'prompts'} in this deck · {depth(total, 5, 20)} pool</p>
    <div className="actions"><button type="button" onClick={() => draw()}>{card ? 'Draw another' : 'Draw a prompt'}</button><button type="button" className="secondary-button" onClick={() => { setLocked({}); show(dailyCard()); setNote("Today's prompt. Everyone gets the same one today.") }}>Today's prompt</button></div>
    <div role="status">{note && <p>{note} {undo && <button type="button" className="secondary-button" onClick={() => { setFilters(undo); setUndo(null); setNote(''); setCard(null); setSeen(new Set()) }}>Undo</button>}</p>}
      {card && <figure className="rd-prompt-card">{card.rating === 'mature' && <p className="rd-prompt-warning"><strong>Mature:</strong> {card.contentWarnings.map(label).join(', ')}</p>}<blockquote className="rd-prompt">{card.text}</blockquote><figcaption className="field-help">{label(card.category)} · {card.tone.map(label).join(', ')} · {card.genre.map(label).join(', ')} · {card.characterCount} {card.characterCount === '1' ? 'character' : 'characters'}{card.own && ' · Your prompt'}{'remix' in card && ' · Remix, put together from the deck’s parts'}{card.sourceBlog && <> · Community prompt from <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer">{card.sourceBlog}</a> on Tumblr</>}</figcaption></figure>}
      {status && <p>{status}</p>}</div>
    {card && 'remix' in card && <fieldset className="rd-tool-filters"><legend>Keep when you remix</legend>{Object.entries((card as Remix).remix.slots).map(([slot, text]) => <label key={slot} className="rd-check"><input type="checkbox" checked={locked[slot] === text} onChange={event => setLocked(current => { const next = { ...current }; if (event.target.checked) next[slot] = text; else delete next[slot]; return next })} />{text}</label>)}</fieldset>}
    {card && <div className="actions">
      <button type="button" className="secondary-button" onClick={() => copy(card.text, 'Prompt copied.')}>Copy</button>
      <button type="button" className="secondary-button" onClick={() => { const next = remix(card, locked); if (next) show(next); else setNote('No remix fits this kind and cast yet.') }}>Remix</button>
      <button type="button" className="secondary-button" aria-pressed={Boolean(favorite)} disabled={busy === 'favorite'} onClick={() => void toggleFavorite(card)}>{favorite ? '★ Favourite' : '☆ Favourite'}</button>
      <button type="button" className="secondary-button" disabled={busy === 'notebook'} onClick={() => void saveToNotebook(card)}>Save to Notebook</button>
      <label>Add to a thread<select value={threadId} onChange={event => setThreadId(event.target.value)}><option value="">Choose a thread</option>{threads?.map(thread => <option key={thread.id} value={thread.id}>{spokenTitle(thread.title)}</option>)}{threads === null && <option disabled>Loading threads…</option>}{threads?.length === 0 && <option disabled>No threads yet</option>}</select></label>
      <button type="button" className="secondary-button" disabled={!threads?.some(thread => thread.id === threadId) || busy === 'thread'} onClick={() => void addToThread(card)}>Add to thread notes</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    <SavedItems title="Favourites" items={items.of('favorite')} empty="Prompts you favourite show up here." copy={copy} remove={item => void items.remove(item).catch(problem => setError((problem as Error).message))} />
    <SavedItems title="Recently drawn" items={items.of('history')} empty="Your last 30 draws show up here." copy={copy} remove={item => void items.remove(item).catch(problem => setError((problem as Error).message))} />
    <SavedItems title="Your prompts" items={items.of('custom')} empty="Write your own prompts here, then choose “Built-in and mine” or “Only mine” under Deck." copy={copy} remove={async item => { if (await confirmAction(`Delete “${item.payload.text}” from your prompts?`, 'Delete prompt')) void items.remove(item).catch(problem => setError((problem as Error).message)) }}>
      <form onSubmit={event => void addOwn(event)}>
        <label>Prompt (one per line to add several)<textarea name="text" value={ownText} maxLength={20000} onChange={event => { setOwnText(event.target.value); saveDraftLocal(DRAFT_KEY, event.target.value) }} /></label>
        <div className="rd-tool-filters">{tagSelect('category', 'Its kind', CATEGORIES, filters.category)}{tagSelect('tone', 'Its tone', TONES, filters.tone)}{tagSelect('genre', 'Its genre', GENRES, filters.genre)}{tagSelect('characters', 'Its characters', CHARACTER_COUNTS, filters.characters)}<label className="rd-check"><input type="checkbox" name="mature" />It's mature</label></div>
        <div className="actions"><button type="submit" disabled={busy === 'own'}>Add to my deck</button></div>
      </form>
    </SavedItems>
  </>
}
