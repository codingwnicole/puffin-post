import { describe, expect, it } from 'vitest'
import { composeTitle, spokenTitle, threadTitles, type TitleRow } from '../../src/shared/thread-title'

const row = (id: string, partners: string[], extra: Partial<TitleRow> = {}): TitleRow =>
  ({ id, own: 'Felix', partners, label: '', tags: [], startedAt: '2026-12-03T10:00:00.000Z', ...extra })
const titles = (rows: TitleRow[], joiner?: string) => Object.fromEntries([...threadTitles(rows, joiner)].map(([id, title]) => [id, title.title]))

describe('thread titles', () => {
  it('puts the writer first, keeps order, and drops repeats', () => {
    expect(titles([row('a', ['June'])])).toEqual({ a: 'Felix × June' })
    expect(titles([row('a', ['June', 'Theo', 'june', 'Felix'])])).toEqual({ a: 'Felix × June × Theo' })
    expect(titles([row('a', ['June'])], '&')).toEqual({ a: 'Felix & June' })
  })
  it('says ? when nobody is known', () => {
    expect(composeTitle('Felix', [])).toBe('Felix × ?')
  })
  it('tells threads with the same characters apart: label, then scene tag, then date', () => {
    expect(titles([row('a', ['June'], { label: 'rooftop' }), row('b', ['June'], { tags: ['ooc', 'v: college'] }), row('c', ['June'])]))
      .toEqual({ a: 'Felix × June — rooftop', b: 'Felix × June — college', c: 'Felix × June — 3 Dec' })
  })
  it('skips a scene tag both threads share, or one that only repeats the names', () => {
    expect(titles([row('a', ['June'], { tags: ['verse: main', 'thread: felix and june'] }), row('b', ['June'], { tags: ['verse: main'], startedAt: '2026-12-09T00:00:00Z' })]))
      .toEqual({ a: 'Felix × June — 3 Dec', b: 'Felix × June — 9 Dec' })
  })
  it('adds the year only when the years differ, and a number only on the same day', () => {
    expect(titles([row('a', ['June']), row('b', ['June'], { startedAt: '2025-12-03T00:00:00Z' })]))
      .toEqual({ a: 'Felix × June — 3 Dec 2026', b: 'Felix × June — 3 Dec 2025' })
    expect(titles([row('a', ['June']), row('b', ['June'], { startedAt: '2026-12-03T12:00:00Z' })]))
      .toEqual({ a: 'Felix × June — 3 Dec', b: 'Felix × June — 3 Dec, no. 2' })
  })
  it('does not depend on the order rows arrive in', () => {
    const rows = [row('a', ['June']), row('b', ['June'], { startedAt: '2026-12-03T12:00:00Z' }), row('c', ['Theo'])]
    expect(titles([...rows].reverse())).toEqual(titles(rows))
  })
  it('always shows a label the writer typed', () => {
    expect(titles([row('a', ['June'], { label: 'rooftop' })])).toEqual({ a: 'Felix × June — rooftop' })
    expect(titles([row('a', ['June'], { label: 'rooftop' }), row('b', ['June'], { label: 'Rooftop' })])).toEqual({ a: 'Felix × June — rooftop', b: 'Felix × June — Rooftop, no. 2' })
  })
  it('keeps a big group readable', () => {
    const many = Array.from({ length: 40 }, (_, i) => `Character Number ${i}`)
    const title = composeTitle('Felix', many)
    expect(title.length).toBeLessThanOrEqual(220)
    expect(title).toMatch(/ \+ \d+ more$/)
  })
  it('has a form a screen reader says sensibly', () => {
    expect(spokenTitle('Felix × June')).toBe('Felix and June')
    expect(spokenTitle('Felix × June × Theo — rooftop')).toBe('Felix, June and Theo, rooftop')
    expect(spokenTitle('Felix × ?')).toBe('Felix and a character not named yet')
    expect(spokenTitle('The rooftop one')).toBe('The rooftop one')
  })
})
