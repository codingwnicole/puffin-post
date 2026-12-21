import { describe, expect, it } from 'vitest'
import { generateNames, NAMES, type NameFilters } from '../../src/web/lib/name-generator'
import { drawCard, filterCards } from '../../src/web/lib/prompt-deck'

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
      if (given.origin === 'japanese' || given.origin === 'korean') expect(parts[0].part).toBe('last')
      else expect(parts[0].part).toBe('first')
    }
  })
  it('never filters family names by gender', () => {
    expect(generateNames({ ...any, part: 'last', origin: 'us', gender: 'masculine' }).length).toBeGreaterThan(0)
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
