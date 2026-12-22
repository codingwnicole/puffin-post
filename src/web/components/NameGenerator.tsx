import { useState } from 'react'
import { ERAS, GENDERS, ORIGINS, THEMES, countNames, generateNames, type NameFilters, type NameRecord, type NameResult } from '../lib/name-generator'
import { depth, label, optionCounts, relax } from '../lib/prompt-deck'
import { useWritingItems, type WritingItem } from '../lib/writing-items'
import { FilterSelect } from './FilterSelect'
import { SavedItems } from './SavedItems'
import sources from '../data/sources.json'

type Source = { title: string; url?: string; license: string; licenseUrl?: string; credit: string; changes: string; status?: 'pending' | 'excluded' }
type NamePayload = { text: string; part?: 'first' | 'last' | 'full'; origin?: string; gender?: string | null; eras?: string[]; themes?: string[]; meaning?: string | null }
const SOURCES = Object.entries(sources.sources as Record<string, Source>).filter(([id, source]) => id !== 'original-prompts' && !source.status) // pending/excluded entries document gaps; no name uses them
const KEYS: (keyof NameFilters)[] = ['origin', 'era', 'gender', 'theme']
const NAMES_OF = { origin: 'origin', era: 'era', gender: 'gender usage', theme: 'theme' } as Record<keyof NameFilters, string>
const MINE = { id: 'mine', label: 'Your names' }

const ownRecord = (item: WritingItem<NamePayload>): NameRecord => ({ id: `own-${item.id}`, name: item.payload.text, part: item.payload.part === 'last' ? 'last' : 'first', gender: item.payload.gender ?? null, origin: item.payload.origin ?? MINE.id, originLabel: MINE.label, eras: item.payload.eras ?? [], themeTags: item.payload.themes ?? [], meaning: item.payload.meaning ?? null, nativeScript: null, fictionalStyle: null, sources: [] })
const payloadOf = (result: NameResult, part: NameFilters['part']): NamePayload => ({ text: result.text, part, origin: result.parts[0].origin, meaning: result.parts.length === 1 ? result.parts[0].meaning : null })

export function NameGenerator({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<NameFilters>({ part: 'first', origin: '', era: '', gender: '', theme: '', search: '' })
  const [results, setResults] = useState<NameResult[] | null>(null)
  const [shownEra, setShownEra] = useState('')
  const [relaxed, setRelaxed] = useState<{ note: string; undo: NameFilters } | null>(null)
  const [seed, setSeed] = useState(''), [includeOwn, setIncludeOwn] = useState(false)
  const [busy, setBusy] = useState(''), [error, setError] = useState('')
  const items = useWritingItems<NamePayload>('name')
  const own = includeOwn ? items.of('custom').map(ownRecord) : []
  const count = (next: NameFilters) => countNames(next, own)
  const origins = own.length ? [...ORIGINS, MINE] : ORIGINS

  const generate = (next: NameFilters, previous = results) => {
    setShownEra(next.era)
    const batch = generateNames(next, 8, seed ? new Set() : new Set(previous?.map(result => result.text)), own, seed)
    setResults(batch)
    if (batch.length) void items.add('history', { text: batch.map(result => result.text).join(', ') }).catch(() => { /* history is a convenience */ })
  }
  // A filter change regenerates shown names right away, so old output never sits under new filters.
  const change = (key: keyof NameFilters, value: string) => {
    const { filters: next, cleared } = key === 'search' ? { filters: { ...filters, search: value }, cleared: [] } : relax({ ...filters, [key]: value }, key, KEYS, count)
    setRelaxed(cleared.length ? { note: `Nothing matched, so we cleared ${cleared.map(k => NAMES_OF[k]).join(' and ')}.`, undo: filters } : null)
    setFilters(next)
    if (results) generate(next, null)
  }
  // "More like this": stay in the chip's naming tradition and regenerate.
  const moreLike = (result: NameResult) => { const next = { ...filters, origin: result.parts[0].origin, search: '' }; setFilters(next); setRelaxed(null); generate(next, null) }
  async function toggleFavorite(result: NameResult) {
    setBusy(result.key); setError('')
    try { const saved = items.favorite(result.text); if (saved) await items.remove(saved); else await items.add('favorite', payloadOf(result, filters.part), result.text) } catch (problem) { setError((problem as Error).message) } finally { setBusy('') }
  }
  async function addOwn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget, form = new FormData(formElement), text = String(form.get('name') ?? '').trim()
    if (!text) return setError('Type a name first.')
    const pick = (key: string) => String(form.get(key) ?? '') || undefined
    setBusy('own'); setError('')
    try {
      await items.add('custom', { text, part: form.get('part') === 'last' ? 'last' : 'first', origin: pick('origin'), gender: pick('gender') ?? null, eras: pick('era') ? [pick('era')!] : [], themes: pick('theme') ? [pick('theme')!] : [], meaning: pick('meaning') ?? null })
      setIncludeOwn(true); formElement.reset()
    } catch (problem) { setError((problem as Error).message) } finally { setBusy('') }
  }

  const total = count(filters)
  const select = (key: keyof NameFilters, text: string, values: [string, string][]) => <FilterSelect label={text} value={filters[key] ?? ''} options={values} counts={optionCounts(filters, key, values.map(([value]) => value), count)} onChange={value => change(key, value)} />
  const optional = (name: string, text: string, values: [string, string][]) => <label>{text}<select name={name} defaultValue=""><option value="">Not set</option>{values.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby="name-gen-title"><h3 id="name-gen-title">Name generator</h3>
    <p className="field-help">Origins describe where a name is used or attested, not anyone's ethnicity. Gender is a usage label and applies to given names only. Names marked invented are original, not attested; “works for” means a name suits that era without being recorded in it.</p>
    <div className="rd-tool-filters">
      <FilterSelect label="Kind" value={filters.part} options={[['first', 'Given name'], ['last', 'Family name'], ['full', 'Full name']]} counts={optionCounts(filters, 'part', ['first', 'last', 'full'], count)} onChange={value => change('part', value)} any={false} />
      {select('origin', 'Origin or style', origins.map(origin => [origin.id, origin.label]))}
      {select('era', 'Era', ERAS.map(era => [era, label(era)]))}
      {select('gender', 'Gender usage', GENDERS.map(gender => [gender, label(gender)]))}
      {select('theme', 'Theme', THEMES.map(theme => [theme, label(theme)]))}
      <label>Starts with or means<input value={filters.search} maxLength={40} onChange={event => change('search', event.target.value)} placeholder="Optional" /></label>
      <label>Seed<input value={seed} maxLength={40} onChange={event => setSeed(event.target.value)} placeholder="Optional" aria-describedby="name-seed-help" /></label>
      {items.of('custom').length > 0 && <label className="rd-check"><input type="checkbox" checked={includeOwn} onChange={event => { setIncludeOwn(event.target.checked); if (!event.target.checked && filters.origin === MINE.id) change('origin', '') }} />Include my names</label>}
    </div>
    <p className="field-help" id="name-seed-help">The same seed and filters give the same names, so you can share a batch.</p>
    <p className="field-help" aria-live="polite">{total} {total === 1 ? 'name matches' : 'names match'} · {depth(total, 24, 100)} pool{total === 0 && filters.search ? ` · nothing starts with or means “${filters.search}” here` : ''}</p>
    {relaxed && <p role="status">{relaxed.note} <button type="button" className="secondary-button" onClick={() => { setFilters(relaxed.undo); setRelaxed(null); setResults(null) }}>Undo</button></p>}
    <div className="actions"><button type="button" onClick={() => generate(filters)}>Generate names</button>{results && results.length > 1 && <button type="button" className="secondary-button" onClick={() => copy(results.map(result => result.text).join('\n'), 'All names copied.')}>Copy all</button>}</div>
    <div role="status">{results && <ul className="rd-name-list" aria-label="Generated names">{results.map(result => { const saved = Boolean(items.favorite(result.text)); return <li key={result.key}>
      <button type="button" className="secondary-button" onClick={() => copy(result.text, `${result.text} copied.`)}>{result.text}{result.parts.some(part => part.nativeScript) && <span lang={result.parts[0].origin === 'ancient-greek' ? 'grc' : undefined} className="rd-name-native"> {result.parts.map(part => part.nativeScript ?? part.name).join(' ')}</span>}{result.parts.some(part => part.fictionalStyle) ? <span className="rd-name-native"> · invented</span> : result.parts.some(part => part.id.startsWith('own-')) ? <span className="rd-name-native"> · yours</span> : shownEra && !result.parts.every(part => part.eras.includes(shownEra)) && <span className="rd-name-native"> · works for {label(shownEra).toLowerCase()}</span>}</button>
      <button type="button" className="text-button" aria-pressed={saved} aria-label={`${saved ? 'Remove' : 'Save'} ${result.text} ${saved ? 'from' : 'to'} favourites`} disabled={busy === result.key} onClick={() => void toggleFavorite(result)}>{saved ? '★' : '☆'}</button>
      <button type="button" className="text-button" aria-label={`More names like ${result.text}`} onClick={() => moreLike(result)}>More like this</button>
      {result.parts.length === 1 && result.parts[0].meaning && <small className="field-help"> “{result.parts[0].meaning}”</small>}</li> })}</ul>}</div>
    {error && <p role="alert">{error}</p>}
    <SavedItems title="Favourites" items={items.of('favorite')} empty="Names you star show up here." copy={copy} remove={item => void items.remove(item).catch(problem => setError((problem as Error).message))} />
    <SavedItems title="Recently generated" items={items.of('history')} empty="Your last 30 batches show up here." copy={copy} remove={item => void items.remove(item).catch(problem => setError((problem as Error).message))} />
    <SavedItems title="Your names" items={items.of('custom')} empty="Add names of your own, then tick “Include my names”." copy={copy} remove={item => void items.remove(item).catch(problem => setError((problem as Error).message))}>
      <form onSubmit={event => void addOwn(event)}>
        <div className="rd-tool-filters">
          <label>Your name<input name="name" maxLength={200} required /></label>
          <label>Its kind<select name="part" defaultValue="first"><option value="first">Given name</option><option value="last">Family name</option></select></label>
          {optional('origin', 'Its origin or style', ORIGINS.map(origin => [origin.id, origin.label]))}
          {optional('era', 'Its era', ERAS.map(era => [era, label(era)]))}
          {optional('gender', 'Its gender usage', GENDERS.map(gender => [gender, label(gender)]))}
          {optional('theme', 'Its theme', THEMES.map(theme => [theme, label(theme)]))}
          <label>Its meaning<input name="meaning" maxLength={200} placeholder="Optional" /></label>
        </div>
        <div className="actions"><button type="submit" disabled={busy === 'own'}>Add to my names</button></div>
      </form>
    </SavedItems>
    <details className="rd-credits"><summary>Name sources</summary><ul>{SOURCES.map(([id, source]) => <li key={id}>{source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.credit}</a> : source.credit}, {source.licenseUrl ? <a href={source.licenseUrl} target="_blank" rel="noopener noreferrer">{source.license}</a> : source.license}. {source.changes}</li>)}</ul></details>
  </section>
}
