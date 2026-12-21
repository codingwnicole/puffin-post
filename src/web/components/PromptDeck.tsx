import { useState } from 'react'
import { CATEGORIES, CHARACTER_COUNTS, GENRES, TONES, depth, drawCard, filterCards, label, optionCounts, relax, type PromptCard, type PromptFilters } from '../lib/prompt-deck'
import { FilterSelect } from './FilterSelect'

type Key = 'category' | 'tone' | 'genre' | 'characters'
const KEYS: Key[] = ['category', 'tone', 'genre', 'characters']
const NAMES_OF: Record<Key, string> = { category: 'kind', tone: 'tone', genre: 'genre', characters: 'characters' }
const count = (filters: PromptFilters) => filterCards(filters).length

export function PromptDeck({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<PromptFilters>({ category: '', tone: '', genre: '', characters: '', mature: false })
  const [card, setCard] = useState<PromptCard | null>(null), [seen, setSeen] = useState<Set<string>>(new Set())
  const [note, setNote] = useState(''), [undo, setUndo] = useState<PromptFilters | null>(null)
  const draw = (next = filters, previous = seen) => {
    const drawn = drawCard(next, previous, card?.id)
    setCard(drawn.card); setSeen(drawn.seen)
    setNote(previous.size && drawn.seen.size === 1 ? `You've seen all ${count(next)} — reshuffled.` : '')
  }
  // A filter change starts a fresh cycle and redraws a shown card at once, so old output never sits under new filters.
  const change = (key: Key | 'mature', value: string | boolean) => {
    const { filters: next, cleared } = relax({ ...filters, [key]: value }, key, KEYS, count)
    setUndo(cleared.length ? filters : null)
    setFilters(next); setSeen(new Set())
    if (card) draw(next, new Set())
    if (cleared.length) setNote(`Nothing matched, so we cleared ${cleared.map(k => NAMES_OF[k as Key]).join(' and ')}.`)
  }
  const total = count(filters)
  const select = (key: Key, text: string, values: string[]) => <FilterSelect label={text} value={filters[key]} options={values.map(value => [value, key === 'characters' ? value : label(value)])} counts={optionCounts(filters, key, values, count)} onChange={value => change(key, value)} />
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby="prompt-deck-title"><h3 id="prompt-deck-title">Prompt deck</h3>
    <p className="field-help">Original scene starters. They don't assume who your characters are.</p>
    <div className="rd-tool-filters">
      {select('category', 'Kind', CATEGORIES)}{select('tone', 'Tone', TONES)}{select('genre', 'Genre', GENRES)}{select('characters', 'Characters', CHARACTER_COUNTS)}
      <label className="rd-check"><input type="checkbox" checked={filters.mature} onChange={event => change('mature', event.target.checked)} />Include mature prompts</label>
    </div>
    <p className="field-help" aria-live="polite">{total} {total === 1 ? 'prompt' : 'prompts'} in this deck · {depth(total, 5, 20)} pool</p>
    <div className="actions"><button type="button" onClick={() => draw()}>{card ? 'Draw another' : 'Draw a prompt'}</button>{card && <button type="button" className="secondary-button" onClick={() => copy(card.text, 'Prompt copied.')}>Copy</button>}</div>
    <div role="status">{note && <p>{note} {undo && <button type="button" className="secondary-button" onClick={() => { setFilters(undo); setUndo(null); setNote(''); setCard(null); setSeen(new Set()) }}>Undo</button>}</p>}
      {card && <figure className="rd-prompt-card">{card.rating === 'mature' && <p className="rd-prompt-warning"><strong>Mature:</strong> {card.contentWarnings.map(label).join(', ')}</p>}<blockquote className="rd-prompt">{card.text}</blockquote><figcaption className="field-help">{label(card.category)} · {card.tone.map(label).join(', ')} · {card.genre.map(label).join(', ')} · {card.characterCount} {card.characterCount === '1' ? 'character' : 'characters'}{card.sourceBlog && <> · Community prompt from <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer">{card.sourceBlog}</a> on Tumblr</>}</figcaption></figure>}</div>
  </section>
}
