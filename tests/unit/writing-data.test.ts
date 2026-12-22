import { describe, expect, it } from 'vitest'
import { countNames, ERAS, FAMILY_FIRST, generateNames, GENDERS, NAMES, ORIGINS, THEMES, type NameFilters, type NamePart } from '../../src/web/lib/name-generator'
import { inventedNames } from '../../src/web/lib/invented-names'
import nameData from '../../src/web/data/name-generator.json'
import sourceData from '../../src/web/data/sources.json'
import { CATEGORIES, CHARACTER_COUNTS, dailyCard, drawCard, filterCards, GENRES, TONES, type PromptFilters } from '../../src/web/lib/prompt-deck'
import { relax } from '../../src/web/lib/tool-filters'
import { remix } from '../../src/web/lib/prompt-remix'
import remixData from '../../src/web/data/prompt-remix.json'

const STYLES = nameData.fictionalStyles
const any: NameFilters = { part: 'first', origin: '', era: '', gender: '', theme: '' }
const byId = new Map(NAMES.map(name => [name.id, name]))

describe('name generator', () => {
  it('applies every filter to given names and returns distinct results', () => {
    const results = generateNames({ ...any, origin: 'us', era: 'victorian', gender: 'feminine' }, 10)
    expect(results.length).toBeGreaterThan(0)
    expect(new Set(results.map(r => r.text)).size).toBe(results.length)
    for (const { parts: [name] } of results) expect([name.origin, name.eras.includes('victorian'), name.gender]).toEqual(['us', true, 'feminine'])
  })
  it('returns nothing rather than inventing a combination the data lacks', () => {
    expect(generateNames({ ...any, part: 'last', origin: 'ancient-greek' })).toEqual([])
    expect(generateNames({ ...any, part: 'full', origin: 'france' })).toEqual([])
  })
  it('pairs full names inside one origin and era, family name first for Japanese and Korean', () => {
    for (const result of generateNames({ ...any, part: 'full' }, 30)) {
      const parts = result.parts.map(part => byId.get(part.id)!)
      expect(new Set(parts.map(part => part.fictionalStyle ?? part.origin)).size).toBe(1)
      const given = parts.find(part => part.part === 'first')!
      if (FAMILY_FIRST.has(given.origin)) expect(parts[0].part).toBe('last')
      else expect(parts[0].part).toBe('first')
    }
  })
  it('never filters family names by gender', () => {
    expect(generateNames({ ...any, part: 'last', origin: 'us', gender: 'masculine' }).length).toBeGreaterThan(0)
  })
  it('credits every name to a used source, never a pending or excluded one', () => {
    const credits = sourceData.sources as Record<string, { status?: string }>
    for (const name of NAMES) for (const { id } of name.sources) expect(credits[id] && !credits[id].status, `${name.id} -> ${id}`).toBe(true)
  })
  it('pairs a gendered family name (Kowalski, Kowalska) only with a given name of that gender', () => {
    for (const gender of ['feminine', 'masculine']) for (const { parts } of generateNames({ ...any, part: 'full', origin: 'poland', gender }, 20)) {
      expect([null, gender]).toContain(parts.find(part => part.part === 'last')!.gender)
    }
  })
})

describe('prompt deck', () => {
  it('keeps mature cards out unless opted in', () => {
    const base = { category: '', tone: '', genre: '', characters: '', mature: false }
    expect(filterCards(base).every(card => card.rating === 'general')).toBe(true)
    expect(filterCards({ ...base, mature: true }).some(card => card.rating === 'mature')).toBe(true)
  })
  it('draws every matching card once before repeating', () => {
    const filters = { category: 'dialogue', tone: '', genre: '', characters: '', mature: false }
    const total = filterCards(filters).length
    let seen = new Set<string>(), drawn: string[] = []
    for (let i = 0; i < total; i++) { const next = drawCard(filters, seen); seen = next.seen; drawn.push(next.card!.id) }
    expect(new Set(drawn).size).toBe(total)
    const again = drawCard(filters, seen, drawn.at(-1))
    expect(again.card!.id).not.toBe(drawn.at(-1))
  })
  it('returns no card for an empty intersection', () => {
    expect(drawCard({ category: 'dialogue', tone: '', genre: 'western', characters: '3+', mature: false }, new Set()).card).toBeNull()
  })
})

// Coverage matrix: every filter combination, against shipped data. An option is disabled exactly when its count is 0,
// so the checks are that the count agrees with what Generate/Draw returns, and that relaxing always finds a match.
const withAny = (values: string[]) => ['', ...values]
describe('coverage matrix', () => {
  it('names: count matches generation for all combinations, and zero combinations relax to a match', () => {
    let combos = 0
    // relax() asks about the same few filters over and over (3 in 4 calls), so each count is worked out once.
    const counts = new Map<string, number>()
    const count = (f: NameFilters) => {
      const key = JSON.stringify([f.part, f.origin, f.era, f.gender, f.theme])
      if (!counts.has(key)) counts.set(key, countNames(f))
      return counts.get(key)!
    }
    for (const part of ['first', 'last', 'full'] as NamePart[]) for (const origin of withAny(ORIGINS.map(o => o.id))) for (const era of withAny(ERAS)) for (const gender of withAny(GENDERS)) for (const theme of withAny(THEMES)) {
      const filters = { part, origin, era, gender, theme }
      const n = count(filters)
      combos++
      expect(generateNames(filters).length > 0, JSON.stringify(filters)).toBe(n > 0)
      if (!n) expect(count(relax(filters, 'theme', ['origin', 'era', 'gender', 'theme'], count).filters)).toBeGreaterThan(0)
    }
    expect(combos).toBe(61824)
  }, 120_000) // ponytail: full enumeration grows with every origin (61,824 combinations now)
  it('prompts: count matches drawing for all combinations, and zero combinations relax to a match', () => {
    let combos = 0
    const count = (f: PromptFilters) => filterCards(f).length
    for (const mature of [false, true]) for (const category of withAny(CATEGORIES)) for (const tone of withAny(TONES)) for (const genre of withAny(GENRES)) for (const characters of withAny(CHARACTER_COUNTS)) {
      const filters = { category, tone, genre, characters, mature }
      combos++
      expect(drawCard(filters, new Set()).card !== null).toBe(count(filters) > 0)
      if (!count(filters)) expect(count(relax(filters, 'mature', ['category', 'tone', 'genre', 'characters'], count).filters)).toBeGreaterThan(0)
    }
    expect(combos).toBe(5040)
  })
  it('the two reported dead ends are now disabled options, not draws', () => {
    expect(countNames({ part: 'first', origin: 'korean', era: 'futuristic', gender: 'unisex-neutral', theme: 'fantasy' })).toBe(0)
    expect(filterCards({ category: '', tone: 'angst', genre: 'magical-realism', characters: '1', mature: false }).length).toBeGreaterThan(0)
  })
})

describe('phase 3 prompts', () => {
  it('every genre, tone and cast size has at least one prompt with mature off', () => {
    for (const characters of CHARACTER_COUNTS) for (const genre of GENRES) for (const tone of TONES) expect(filterCards({ category: '', tone, genre, characters, mature: false }).length, `${genre}/${tone}/${characters}`).toBeGreaterThan(0)
  })
  it('has no duplicate or near-duplicate prompt text', () => {
    // Near-duplicate: more than 60% of the longer prompt's words shared, in any order.
    const words = filterCards({ category: '', tone: '', genre: '', characters: '', mature: true }).map(card => new Set(card.text.toLowerCase().match(/[a-z’']+/g)))
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
      const shared = [...words[i]].filter(word => words[j].has(word)).length
      expect(shared / Math.max(words[i].size, words[j].size), `prompts ${i} and ${j}`).toBeLessThan(0.6)
    }
  })
})

describe('phase 2 names', () => {
  it('modern names work for futuristic settings without claiming attestation', () => {
    const results = generateNames({ ...any, part: 'full', origin: 'korean', era: 'futuristic' })
    expect(results.length).toBeGreaterThan(0)
    for (const { parts } of results) for (const part of parts) expect(part.eras).toEqual(['modern'])
  })
  it('the invented engine is seeded, never repeats an existing name, and stays labeled invented', () => {
    const generated = NAMES.filter(name => name.id.startsWith('gen-'))
    expect(generated.length).toBeGreaterThan(200)
    const shipped = new Set(NAMES.filter(name => !name.id.startsWith('gen-')).map(name => name.name))
    expect(new Set(generated.map(name => name.name)).size).toBe(generated.length)
    expect(generated.some(name => shipped.has(name.name))).toBe(false)
    expect(generated.every(name => name.fictionalStyle && name.origin === 'invented' && name.sources[0].id === 'original-names')).toBe(true)
    const shippedRecords = NAMES.filter(name => !name.id.startsWith('gen-'))
    expect(inventedNames(shippedRecords, STYLES).map(name => name.name)).toEqual(generated.map(name => name.name))
  })
})

describe('writing tools extras', () => {
  it('the same seed and filters give the same names, and search narrows by start or meaning', () => {
    const filters: NameFilters = { part: 'full', origin: '', era: '', gender: '', theme: '' }
    expect(generateNames(filters, 8, new Set(), [], 'kettle').map(r => r.text)).toEqual(generateNames(filters, 8, new Set(), [], 'kettle').map(r => r.text))
    const found = generateNames({ ...filters, part: 'first', search: 'ma' }, 8)
    expect(found.length).toBeGreaterThan(0)
    expect(found.every(r => r.text.toLowerCase().startsWith('ma') || r.parts[0].meaning?.toLowerCase().includes('ma'))).toBe(true)
  })
  it("a writer's own names and prompts join only when included", () => {
    const own = [{ id: 'own-1', name: 'Zzyra', part: 'first' as const, gender: null, origin: 'mine', originLabel: 'Your names', eras: [], themeTags: [], meaning: null, nativeScript: null, fictionalStyle: null, sources: [] }]
    const filters: NameFilters = { part: 'first', origin: 'mine', era: '', gender: '', theme: '' }
    expect(countNames(filters)).toBe(0)
    expect(generateNames(filters, 8, new Set(), own).map(r => r.text)).toEqual(['Zzyra'])
    const card = { id: 'own-p', text: 'Mine.', category: 'dialogue', tone: ['fluff'], genre: ['noir'], characterCount: '2', rating: 'general' as const, contentWarnings: [], own: true }
    const base = { category: '', tone: '', genre: '', characters: '', mature: false }
    expect(filterCards({ ...base, deck: 'mine' }, [card])).toEqual([card])
    expect(filterCards(base, [card])).not.toContain(card)
    expect(dailyCard('2026-12-22')).toBe(dailyCard('2026-12-22'))
    expect(dailyCard('2026-12-22').rating).toBe('general')
  })
})

describe('prompt remix', () => {
  it('fills every kind, tone, genre and cast with tagged parts that fit', () => {
    for (const category of CATEGORIES) for (const tone of TONES) for (const genre of GENRES) for (const characterCount of CHARACTER_COUNTS) {
      const card = remix({ category, tone: [tone], genre: [genre], characterCount })
      expect(card, `${category}/${tone}/${genre}/${characterCount}`).not.toBeNull()
      expect(card!.text).not.toMatch(/[{}]/)
      for (const [slot, text] of Object.entries(card!.remix.slots)) {
        const part = (remixData.slots as Record<string, { text: string; genre?: string[]; tone?: string[] }[]>)[slot].find(entry => entry.text === text)!
        expect(!part.genre || part.genre.includes(genre)).toBe(true)
        expect(!part.tone || part.tone.includes(tone)).toBe(true)
      }
    }
  })

  it('keeps a locked part', () => {
    const first = remix({ category: 'scene-starter', tone: ['humor'], genre: ['noir'], characterCount: '2' })!
    const [slot, text] = Object.entries(first.remix.slots).find(([name]) => name === 'setting') ?? Object.entries(first.remix.slots)[0]
    for (let i = 0; i < 20; i++) {
      const next = remix(first, { [slot]: text })!
      expect(next.remix.slots[slot]).toBe(text)
    }
  })
})
