// Prompt deck over the owner-supplied original cards (src/web/data/prompt-deck.json).
// General cards only unless the writer opts in to mature ones; filters apply together; a skipped card
// doesn't come back until the rest of the filtered deck has been drawn.
import data from '../data/prompt-deck.json'

export type PromptCard = { id: string; text: string; category: string; tone: string[]; genre: string[]; characterCount: string; rating: 'general' | 'mature'; contentWarnings: string[] }
export type PromptFilters = { category: string; tone: string; genre: string; characters: string; mature: boolean }

export const CARDS = data.cards as PromptCard[]
const uniq = (values: string[]) => [...new Set(values)].sort()
export const CATEGORIES = uniq(CARDS.map(card => card.category))
export const TONES = uniq(CARDS.flatMap(card => card.tone))
export const GENRES = uniq(CARDS.flatMap(card => card.genre))
export const CHARACTER_COUNTS = ['1', '2', '3+']

export const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ')

export function filterCards(filters: PromptFilters) {
  return CARDS.filter(card => (filters.mature || card.rating === 'general')
    && (!filters.category || card.category === filters.category)
    && (!filters.tone || card.tone.includes(filters.tone))
    && (!filters.genre || card.genre.includes(filters.genre))
    && (!filters.characters || card.characterCount === filters.characters))
}

// Draw one card not in `seen`; once every match has been seen, start a new cycle (but not with the card just shown).
export function drawCard(filters: PromptFilters, seen: Set<string>, current?: string): { card: PromptCard | null; seen: Set<string> } {
  const pool = filterCards(filters)
  if (!pool.length) return { card: null, seen }
  let fresh = pool.filter(card => !seen.has(card.id))
  if (!fresh.length) { seen = new Set(); fresh = pool.length > 1 ? pool.filter(card => card.id !== current) : pool }
  const card = fresh[crypto.getRandomValues(new Uint32Array(1))[0] % fresh.length]
  return { card, seen: new Set(seen).add(card.id) }
}
