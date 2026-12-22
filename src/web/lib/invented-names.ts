// Seeded invented-name engine for the original invented styles in name-generator.json.
// Given names: an order-2 letter chain trained on the style's own hand-made names. Family names: the style's
// compounds re-paired (Moth+wake). Output is fixed by the seed, so everyone gets the same bank and the
// coverage test stays stable. Every record keeps its fictionalStyle, so chips label it invented.
// ponytail: a fixed bank of PER_STYLE per style built at load; switch to on-demand generation if a pool ever needs more.
import type { NameRecord } from './name-generator'

const PER_STYLE = 40
// Editorial split of each style's family names into two parts, so they can be re-paired.
const COMPOUNDS: Record<string, string[][]> = {
  inkcourt: [['Moth', 'vault'], ['Vellum', 'wake'], ['Bell', 'hush'], ['Cinder', 'folio'], ['Ink', 'cairn'], ['Spire', 'hollow']],
  hedgerow: [['Hush', 'mill'], ['Kettle', 'bank'], ['Mallow', 'stitch'], ['Orchard', 'wake'], ['Moss', 'wick'], ['Button', 'ford']],
  orbit: [['Phase', 'well'], ['Spin', 'drift'], ['Lens', 'lock'], ['Vant', 'relay'], ['Oss', 'vector'], ['Rim', 'phase']],
  'sky-forge': [['Flint', 'wake'], ['Lode', 'stone'], ['Cloud', 'weft'], ['Brass', 'orbit'], ['Ash', 'meridian']],
}

export function mulberry32(seed: number) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function chainNames(words: string[], taken: Set<string>, random: () => number, count: number) {
  const next = new Map<string, string[]>()
  for (const word of words) { const w = `^^${word.toLowerCase()}$`; for (let i = 2; i < w.length; i++) next.set(w.slice(i - 2, i), [...(next.get(w.slice(i - 2, i)) ?? []), w[i]]) }
  const out: string[] = []
  for (let tries = 0; tries < count * 50 && out.length < count; tries++) {
    let name = '^^'
    while (!name.endsWith('$') && name.length < 14) { const options = next.get(name.slice(-2))!; name += options[Math.floor(random() * options.length)] }
    const word = name.slice(2, -1)
    const display = word.charAt(0).toUpperCase() + word.slice(1)
    if (word.length < 4 || word.length > 9 || !name.endsWith('$') || taken.has(display)) continue
    taken.add(display); out.push(display)
  }
  return out
}

export function inventedNames(names: NameRecord[], styles: { id: string; era: string; themeTags: string[] }[], seed = 1): NameRecord[] {
  const random = mulberry32(seed)
  const taken = new Set(names.map(name => name.name))
  return styles.flatMap(style => {
    const own = names.filter(name => name.fictionalStyle === style.id)
    const base = { gender: null, origin: 'invented', originLabel: own[0].originLabel, eras: [style.era], themeTags: style.themeTags, meaning: null, nativeScript: null, fictionalStyle: style.id, sources: [{ id: 'original-names' }] }
    // Gender is a usage label; a coined name has no usage yet, so it's neutral.
    const firsts = chainNames(own.filter(name => name.part === 'first').map(name => name.name), taken, random, PER_STYLE)
      .map(name => ({ ...base, id: `gen-${style.id}-first-${name}`, name, part: 'first' as const, gender: 'unisex-neutral' }))
    const parts = COMPOUNDS[style.id] ?? []
    const lasts = parts.flatMap(([head]) => parts.map(([, tail]) => head + tail)).filter(name => !taken.has(name))
      .map(name => ({ ...base, id: `gen-${style.id}-last-${name}`, name, part: 'last' as const }))
    return [...firsts, ...lasts]
  })
}
