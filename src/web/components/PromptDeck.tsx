import { useState } from 'react'
import { CATEGORIES, CHARACTER_COUNTS, GENRES, TONES, drawCard, label, type PromptCard, type PromptFilters } from '../lib/prompt-deck'

export function PromptDeck({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<PromptFilters>({ category: '', tone: '', genre: '', characters: '', mature: false })
  const [card, setCard] = useState<PromptCard | null | undefined>(undefined), [seen, setSeen] = useState<Set<string>>(new Set())
  // A filter change starts a fresh cycle, so the new deck isn't judged by cards skipped under the old one.
  const change = (next: PromptFilters) => { setFilters(next); setSeen(new Set()) }
  const draw = () => { const next = drawCard(filters, seen, card?.id); setCard(next.card); setSeen(next.seen) }
  const select = (key: 'category' | 'tone' | 'genre' | 'characters', text: string, values: string[]) => <label>{text}<select value={filters[key]} onChange={event => change({ ...filters, [key]: event.target.value })}><option value="">Any</option>{values.map(value => <option key={value} value={value}>{key === 'characters' ? value : label(value)}</option>)}</select></label>
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby="prompt-deck-title"><h3 id="prompt-deck-title">Prompt deck</h3>
    <p className="field-help">Original scene starters. They don't assume who your characters are.</p>
    <div className="rd-tool-filters">
      {select('category', 'Kind', CATEGORIES)}{select('tone', 'Tone', TONES)}{select('genre', 'Genre', GENRES)}{select('characters', 'Characters', CHARACTER_COUNTS)}
      <label className="rd-check"><input type="checkbox" checked={filters.mature} onChange={event => change({ ...filters, mature: event.target.checked })} />Include mature prompts</label>
    </div>
    <div className="actions"><button type="button" onClick={draw}>{card ? 'Draw another' : 'Draw a prompt'}</button>{card && <button type="button" className="secondary-button" onClick={() => copy(card.text, 'Prompt copied.')}>Copy</button>}</div>
    <div role="status">{card === null ? <p>No prompts match all of these filters. Try fewer.</p> : card && <figure className="rd-prompt-card">{card.rating === 'mature' && <p className="rd-prompt-warning"><strong>Mature:</strong> {card.contentWarnings.map(label).join(', ')}</p>}<blockquote className="rd-prompt">{card.text}</blockquote><figcaption className="field-help">{label(card.category)} · {card.tone.map(label).join(', ')} · {card.characterCount} {card.characterCount === '1' ? 'character' : 'characters'}</figcaption></figure>}</div>
  </section>
}
