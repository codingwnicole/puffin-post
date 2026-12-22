// Remix engine: assembles a prompt from an original template and tagged slot pools (src/web/data/prompt-remix.json).
// Slots must agree with the card's genre and tone; templates say which cast sizes their wording fits.
// Output is labelled a remix; hand-written cards stay the default draw.
import data from '../data/prompt-remix.json'
import type { PromptCard } from './prompt-deck'

type Slot = { text: string; genre?: string[]; tone?: string[] }
type Template = { id: string; category: string; cast: string[]; body: string }
export type Remix = PromptCard & { remix: { template: string; slots: Record<string, string> } }

const TEMPLATES = data.templates as Template[]
const SLOTS = data.slots as Record<string, Slot[]>
const fits = (slot: Slot, genre: string, tone: string) => (!genre || !slot.genre || slot.genre.includes(genre)) && (!tone || !slot.tone || slot.tone.includes(tone))
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// Remix a card: same kind, tone, genre and cast. `locked` slot texts are kept when they still fit.
export function remix(card: Pick<PromptCard, 'category' | 'tone' | 'genre' | 'characterCount'>, locked: Record<string, string> = {}, random = Math.random): Remix | null {
  const tone = card.tone[0] ?? '', genre = card.genre[0] ?? ''
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]
  const templates = TEMPLATES.filter(template => template.category === card.category && template.cast.includes(card.characterCount))
  // Shuffle, then put templates that hold every locked part first, so a kept part survives the remix.
  const holds = (template: Template) => Object.keys(locked).every(name => template.body.includes(`{${name}}`))
  const order = templates.map(template => ({ template, key: random() })).sort((a, b) => Number(holds(b.template)) - Number(holds(a.template)) || a.key - b.key).map(entry => entry.template)
  for (const template of order) {
    const names = [...template.body.matchAll(/\{(\w+)\}/g)].map(match => match[1])
    const slots: Record<string, string> = {}
    for (const name of names) {
      const pool = SLOTS[name].filter(slot => fits(slot, genre, tone))
      const kept = pool.find(slot => slot.text === locked[name])
      if (!pool.length) break
      slots[name] = (kept ?? pick(pool)).text
    }
    if (Object.keys(slots).length < new Set(names).size) continue
    let text = template.body.replace(/\{(\w+)\}/g, (_, name: string) => slots[name])
    text = text.replace(/(^|[.!?”] )([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    return { id: `remix-${template.id}-${Object.values(slots).join('|')}`, text: capital(text), category: card.category, tone: card.tone, genre: card.genre, characterCount: card.characterCount, rating: 'general', contentWarnings: [], remix: { template: template.id, slots } }
  }
  return null
}
