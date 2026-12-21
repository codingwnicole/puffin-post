// Name generator over the owner-supplied research pack (src/web/data/name-generator.json).
// Rules from the pack's README: filters apply together; a full name pairs records from the same origin and era
// (invented names: the same style); gender applies to given names only; never mix pools to reach the count;
// return fewer, or none, rather than invent.
import data from '../data/name-generator.json'
import ingest from '../data/name-ingest.json'
import gaps from '../data/name-gaps.json'
import gapsWiktionary from '../data/name-gaps-wiktionary.json'
import { inventedNames } from './invented-names'

export type NameRecord = { id: string; name: string; part: 'first' | 'last'; gender: string | null; origin: string; originLabel: string; eras: string[]; themeTags: string[]; meaning: string | null; nativeScript: string | null; fictionalStyle: string | null; sources: { id: string; url?: string }[] }
export type NamePart = 'first' | 'last' | 'full'
export type NameFilters = { part: NamePart; origin: string; era: string; gender: string; theme: string }
export type NameResult = { key: string; text: string; parts: NameRecord[] }

// The hand-curated pack wins over the ingested slices (scripts/ingest_names.py) and the owner's gap packs
// when both have a name; later packs only add names the earlier ones lack.
const curated = data.names as NameRecord[]
const nameKey = (name: NameRecord) => `${name.origin}|${name.part}|${name.name.normalize('NFC')}`
const known = new Set(curated.map(nameKey))
const extra = [ingest, gaps, gapsWiktionary].flatMap(pack => pack.names as NameRecord[])
  .filter(name => !known.has(nameKey(name)) && !!known.add(nameKey(name)))
const SHIPPED = [...curated, ...extra]
export const NAMES = [...SHIPPED, ...inventedNames(SHIPPED, data.fictionalStyles)]
// Settings a name works in without being attested there (editorial): today's names suit a near future.
// The chip says "works for …" so it never reads as attested.
const USABLE: Record<string, string[]> = { modern: ['futuristic'] }
export const usableIn = (name: NameRecord, era: string) => name.eras.includes(era) || !name.fictionalStyle && name.eras.some(attested => USABLE[attested]?.includes(era))
export const ORIGINS = Object.entries({ ...gapsWiktionary.origins, ...gaps.origins, ...data.origins } as Record<string, string[]>).map(([id, [label]]) => ({ id, label }))
const uniq = (values: string[]) => [...new Set(values)].sort()
export const ERAS = uniq(NAMES.flatMap(name => name.eras))
export const THEMES = uniq(NAMES.flatMap(name => name.themeTags))
export const GENDERS = ['feminine', 'masculine', 'unisex-neutral']

const FAMILY_FIRST = new Set(['japanese', 'korean'])
const TWO_FAMILY = new Set(['mexico', 'spain'])
const random = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n
const pick = <T,>(list: T[]) => list[random(list.length)]
// A pool is one naming tradition: an origin, or one invented style.
const poolOf = (name: NameRecord) => name.fictionalStyle ? 'invented:' + name.fictionalStyle : name.origin

function matches(name: NameRecord, filters: NameFilters, part: 'first' | 'last', lenientTheme: boolean) {
  if (name.part !== part) return false
  if (filters.origin && name.origin !== filters.origin) return false
  if (filters.era && !usableIn(name, filters.era)) return false
  if (part === 'first' && filters.gender && name.gender !== filters.gender) return false
  if (filters.theme && !name.themeTags.includes(filters.theme) && !(lenientTheme && name.themeTags.length === 0)) return false
  return true
}

function fullNames(given: NameRecord, family: NameRecord[]) {
  const sameEra = family.filter(last => poolOf(last) === poolOf(given) && last.eras.some(era => given.eras.includes(era)))
  if (!sameEra.length) return null
  const first = pick(sameEra)
  if (FAMILY_FIRST.has(given.origin)) return [first, given]
  const second = TWO_FAMILY.has(given.origin) ? sameEra.filter(last => last.id !== first.id) : []
  return second.length ? [given, first, pick(second)] : [given, first]
}

// Pools of candidates by naming tradition, so a big pool can't crowd out small ones. Full names keep only given names that can pair.
function namePools(filters: NameFilters) {
  const firsts = NAMES.filter(name => matches(name, filters, 'first', false))
  const lasts = NAMES.filter(name => matches(name, filters, 'last', filters.part === 'full'))
  const pools = new Map<string, NameRecord[]>()
  for (const name of filters.part === 'last' ? lasts : firsts) {
    if (filters.part === 'full' && !lasts.some(last => poolOf(last) === poolOf(name) && last.eras.some(era => name.eras.includes(era)))) continue
    pools.set(poolOf(name), [...(pools.get(poolOf(name)) ?? []), name])
  }
  return { pools, lasts }
}

export const countNames = (filters: NameFilters) => [...namePools(filters).pools.values()].reduce((n, pool) => n + pool.length, 0)

// `avoid` holds the previous batch; it's skipped while there's room, so a small pool still fills a batch.
export function generateNames(filters: NameFilters, count = 8, avoid = new Set<string>()): NameResult[] {
  const { pools, lasts } = namePools(filters)
  const results = new Map<string, NameResult>()
  const poolKeys = [...pools.keys()]
  for (let tries = 0; tries < count * 12 && results.size < count && poolKeys.length; tries++) {
    const record = pick(pools.get(pick(poolKeys))!)
    const parts = filters.part === 'full' ? fullNames(record, lasts) : [record]
    if (!parts) continue
    const text = parts.map(part => part.name).join(' ')
    if (avoid.has(text) && tries < count * 8) continue
    results.set(text, { key: parts.map(part => part.id).join('+'), text, parts })
  }
  return [...results.values()]
}
