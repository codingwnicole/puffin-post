// Prompt deck over the owner-supplied original cards (src/web/data/prompt-deck.json) plus community cards
// from Tumblr blogs that say their lists are free to use (src/web/data/prompt-community.json, credited per card).
// General cards only unless the writer opts in to mature ones; filters apply together; a skipped card
// doesn't come back until the rest of the filtered deck has been drawn.
import data from '../data/prompt-deck.json'
import community from '../data/prompt-community.json'

export type PromptCard = { id: string; text: string; category: string; tone: string[]; genre: string[]; characterCount: string; rating: 'general' | 'mature'; contentWarnings: string[]; sourceBlog?: string; sourceUrl?: string; own?: boolean }
export type PromptFilters = { category: string; tone: string; genre: string; characters: string; mature: boolean; deck?: 'built-in' | 'blend' | 'mine' }

export const CARDS = [...data.cards, ...community.cards] as PromptCard[]
const uniq = (values: string[]) => [...new Set(values)].sort()
export const CATEGORIES = uniq(CARDS.map(card => card.category))
export const TONES = uniq(CARDS.flatMap(card => card.tone))
export const GENRES = uniq(CARDS.flatMap(card => card.genre))
export const CHARACTER_COUNTS = ['1', '2', '3+']

// `own` holds the writer's own prompts; the deck filter picks built-in only (default), both, or only theirs.
export function filterCards(filters: PromptFilters, own: PromptCard[] = []) {
  const deck = filters.deck === 'mine' ? own : filters.deck === 'blend' ? [...CARDS, ...own] : CARDS
  return deck.filter(card => (filters.mature || card.rating === 'general')
    && (!filters.category || card.category === filters.category)
    && (!filters.tone || card.tone.includes(filters.tone))
    && (!filters.genre || card.genre.includes(filters.genre))
    && (!filters.characters || card.characterCount === filters.characters))
}

// Draw one card not in `seen`; once every match has been seen, start a new cycle (but not with the card just shown).
export function drawCard(filters: PromptFilters, seen: Set<string>, current?: string, own: PromptCard[] = []): { card: PromptCard | null; seen: Set<string> } {
  const pool = filterCards(filters, own)
  if (!pool.length) return { card: null, seen }
  let fresh = pool.filter(card => !seen.has(card.id))
  if (!fresh.length) { seen = new Set(); fresh = pool.length > 1 ? pool.filter(card => card.id !== current) : pool }
  const card = fresh[crypto.getRandomValues(new Uint32Array(1))[0] % fresh.length]
  return { card, seen: new Set(seen).add(card.id) }
}

// Today's prompt: the same general, built-in card for everyone on a given UTC day. Shown only when asked for.
export function dailyCard(day = new Date().toISOString().slice(0, 10)) {
  const general = CARDS.filter(card => card.rating === 'general')
  let hash = 0
  for (const char of day) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return general[hash % general.length]
}
