// Name generator over the owner-supplied research pack (src/web/data/name-generator.json).
// Rules from the pack's README: filters apply together; a full name pairs records from the same origin and era
// (invented names: the same style); gender applies to given names only; never mix pools to reach the count;
// return fewer, or none, rather than invent.
import data from '../data/name-generator.json'
import ingest from '../data/name-ingest.json'
import gaps from '../data/name-gaps.json'
import gapsWiktionary from '../data/name-gaps-wiktionary.json'
import { inventedNames, mulberry32 } from './invented-names'

export type NameRecord = { id: string; name: string; part: 'first' | 'last'; gender: string | null; origin: string; originLabel: string; eras: string[]; themeTags: string[]; meaning: string | null; nativeScript: string | null; fictionalStyle: string | null; sources: { id: string; url?: string }[] }
export type NamePart = 'first' | 'last' | 'full'
export type NameFilters = { part: NamePart; origin: string; era: string; gender: string; theme: string; search?: string }
export type NameResult = { key: string; text: string; parts: NameRecord[] }

// The hand-curated pack wins over the ingested slices (scripts/ingest_names.py) and the owner's gap packs
// when both have a name; later packs only add names the earlier ones lack.
const curated = data.names as NameRecord[]
// name-ingest.json is compact (scripts/ingest_names.py): one pack per origin and source, rows of
// [name, part, gender code, eras, native script?, Wikidata id?]. Expanded here into full records.
type IngestRow = [string, string, string, string[], string?, string?]
type IngestPack = { origin: string; label: string; sources: string[]; suffix: string | null; names: IngestRow[] }
const GENDER_CODES: Record<string, string | null> = { f: 'feminine', m: 'masculine', u: 'unisex-neutral', '': null }
const expand = ({ origin, label, sources, suffix, names }: IngestPack) => names.map(([name, p, g, eras, native, qid]): NameRecord => {
  const part = p === 'f' ? 'first' : 'last'
  return { id: qid ? `${origin}-${part}-${qid}` : `${origin}-${part}-${name.toLowerCase()}${g ? '-' + g : ''}-${suffix}`, name, part, gender: GENDER_CODES[g], origin, originLabel: label, eras, themeTags: [], meaning: null, nativeScript: native || null, fictionalStyle: null,
    sources: qid ? [{ id: 'wikidata', url: `https://www.wikidata.org/entity/${qid}` }] : sources.map(id => ({ id })) }
})
const nameKey = (name: NameRecord) => `${name.origin}|${name.part}|${name.name.normalize('NFC')}`
const known = new Set(curated.map(nameKey))
const extra = [(ingest.packs as unknown as IngestPack[]).flatMap(expand), gaps.names as NameRecord[], gapsWiktionary.names as NameRecord[]].flat()
  .filter(name => !known.has(nameKey(name)) && !!known.add(nameKey(name)))
const SHIPPED = [...curated, ...extra]
export const NAMES = [...SHIPPED, ...inventedNames(SHIPPED, data.fictionalStyles)]
// Settings a name works in without being attested there (editorial): today's names suit a near future.
// The chip says "works for …" so it never reads as attested.
const USABLE: Record<string, string[]> = { modern: ['futuristic'] }
export const usableIn = (name: NameRecord, era: string) => name.eras.includes(era) || !name.fictionalStyle && name.eras.some(attested => USABLE[attested]?.includes(era))
export const ORIGINS = Object.entries({ ...ingest.origins, ...gapsWiktionary.origins, ...gaps.origins, ...data.origins } as Record<string, string[]>).map(([id, [label]]) => ({ id, label }))
const uniq = (values: string[]) => [...new Set(values)].sort()
export const ERAS = uniq(NAMES.flatMap(name => name.eras))
export const THEMES = uniq(NAMES.flatMap(name => name.themeTags))
export const GENDERS = ['feminine', 'masculine', 'unisex-neutral']

export const FAMILY_FIRST = new Set(['japanese', 'korean', 'chinese', 'vietnamese', 'hungarian'])
const TWO_FAMILY = new Set(['mexico', 'spain'])
const cryptoRandom = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n
let random = cryptoRandom
const pick = <T,>(list: T[]) => list[random(list.length)]
// A pool is one naming tradition: an origin, or one invented style.
const poolOf = (name: NameRecord) => name.fictionalStyle ? 'invented:' + name.fictionalStyle : name.origin

// Candidates by part, and by origin and part, so a filtered count scans only its own origin.
const BY_PART: Record<string, NameRecord[]> = { first: [], last: [] }
const BY_ORIGIN = new Map<string, Record<string, NameRecord[]>>()
for (const name of NAMES) {
  BY_PART[name.part].push(name)
  if (!BY_ORIGIN.has(name.origin)) BY_ORIGIN.set(name.origin, { first: [], last: [] })
  BY_ORIGIN.get(name.origin)![name.part].push(name)
}
const candidates = (filters: NameFilters, part: 'first' | 'last', own: NameRecord[]) => {
  const shipped = filters.origin ? BY_ORIGIN.get(filters.origin)?.[part] ?? [] : BY_PART[part]
  return own.length ? shipped.concat(own.filter(name => name.part === part)) : shipped
}

// A family name fits a given name from the same pool and era. A gendered family name (Polish -ski/-ska)
// only goes with a given name of that gender, or a unisex one.
const fits = (last: NameRecord, given: NameRecord) => poolOf(last) === poolOf(given) && last.eras.some(era => given.eras.includes(era))
  && (!last.gender || !given.gender || given.gender === 'unisex-neutral' || last.gender === given.gender)

function matches(name: NameRecord, filters: NameFilters, part: 'first' | 'last', lenientTheme: boolean) {
  if (name.part !== part) return false
  if (filters.origin && name.origin !== filters.origin) return false
  if (filters.era && !usableIn(name, filters.era)) return false
  if (part === 'first' && filters.gender && name.gender !== filters.gender) return false
  if (filters.theme && !name.themeTags.includes(filters.theme) && !(lenientTheme && name.themeTags.length === 0)) return false
  // Search narrows the name the writer sees first: the given name, or the family name when that's the kind asked for.
  const query = filters.search?.trim().toLowerCase()
  if (query && part === (filters.part === 'last' ? 'last' : 'first') && !name.name.toLowerCase().startsWith(query) && !name.meaning?.toLowerCase().includes(query)) return false
  return true
}

function fullNames(given: NameRecord, family: NameRecord[]) {
  const sameEra = family.filter(last => fits(last, given))
  if (!sameEra.length) return null
  const first = pick(sameEra)
  if (FAMILY_FIRST.has(given.origin)) return [first, given]
  const second = TWO_FAMILY.has(given.origin) ? sameEra.filter(last => last.id !== first.id) : []
  return second.length ? [given, first, pick(second)] : [given, first]
}

// Pools of candidates by naming tradition, so a big pool can't crowd out small ones. Full names keep only given names that can pair.
function namePools(filters: NameFilters, own: NameRecord[] = []) {
  const lasts = candidates(filters, 'last', own).filter(name => matches(name, filters, 'last', filters.part === 'full'))
  const lastsByPool = new Map<string, NameRecord[]>()
  for (const last of lasts) {
    if (!lastsByPool.has(poolOf(last))) lastsByPool.set(poolOf(last), [])
    lastsByPool.get(poolOf(last))!.push(last)
  }
  const pools = new Map<string, NameRecord[]>()
  for (const name of filters.part === 'last' ? lasts : candidates(filters, 'first', own).filter(name => matches(name, filters, 'first', false))) {
    if (filters.part === 'full' && !(lastsByPool.get(poolOf(name)) ?? []).some(last => fits(last, name))) continue
    if (!pools.has(poolOf(name))) pools.set(poolOf(name), [])
    pools.get(poolOf(name))!.push(name)
  }
  return { pools, lasts: filters.part === 'full' ? lasts : [] }
}

export const countNames = (filters: NameFilters, own: NameRecord[] = []) => [...namePools(filters, own).pools.values()].reduce((n, pool) => n + pool.length, 0)

// `avoid` holds the previous batch; it's skipped while there's room, so a small pool still fills a batch.
// `own` is the writer's own list when they include it. A `seed` gives the same batch for the same filters and data.
export function generateNames(filters: NameFilters, count = 8, avoid = new Set<string>(), own: NameRecord[] = [], seed = ''): NameResult[] {
  // ponytail: swaps the module's random source for this synchronous call; pass an rng through if generation ever goes async.
  random = seed ? seeded(seed) : cryptoRandom
  try { return generate(filters, count, avoid, own) } finally { random = cryptoRandom }
}

function seeded(seed: string) {
  let hash = 0
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
  const next = mulberry32(hash)
  return (n: number) => Math.floor(next() * n)
}

function generate(filters: NameFilters, count: number, avoid: Set<string>, own: NameRecord[]): NameResult[] {
  const { pools, lasts } = namePools(filters, own)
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
