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

export const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ')

// Shared by both writing tools: how many matches each option of one filter would leave, given the other filters.
// Data-driven, so new data re-enables options by itself. ponytail: recounts per option on each render, fine at a few hundred records; precompute if the pools grow past ~50k.
export const optionCounts = <F,>(filters: F, key: keyof F, values: string[], count: (filters: F) => number) =>
  new Map(values.map(value => [value, count({ ...filters, [key]: value })]))

// A combination that reaches zero (only reachable via the mature box or a Kind switch) drops other filters,
// last first, until something matches. Returns the relaxed filters and the keys it cleared.
export function relax<F extends Record<string, unknown>>(filters: F, changed: keyof F, keys: (keyof F)[], count: (filters: F) => number) {
  let next = { ...filters }
  const cleared: (keyof F)[] = []
  for (const key of [...keys].reverse().filter(key => key !== changed).concat(keys.includes(changed) ? [changed] : [])) {
    if (count(next) > 0) break
    if (next[key]) { next = { ...next, [key]: '' }; cleared.push(key) }
  }
  return { filters: next, cleared }
}

export const depth = (n: number, healthy: number, deep: number) => n >= deep ? 'deep' : n >= healthy ? 'healthy' : 'thin'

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
