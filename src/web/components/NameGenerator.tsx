import { useState } from 'react'
import { ERAS, GENDERS, ORIGINS, THEMES, countNames, generateNames, type NameFilters, type NameResult } from '../lib/name-generator'
import { depth, label, optionCounts, relax } from '../lib/prompt-deck'
import { FilterSelect } from './FilterSelect'
import sources from '../data/sources.json'

type Source = { title: string; url?: string; license: string; licenseUrl?: string; credit: string; changes: string; status?: 'pending' | 'excluded' }
const SOURCES = Object.entries(sources.sources as Record<string, Source>).filter(([id, source]) => id !== 'original-prompts' && !source.status) // pending/excluded entries document gaps; no name uses them
const KEYS: (keyof NameFilters)[] = ['origin', 'era', 'gender', 'theme']
const NAMES_OF = { origin: 'origin', era: 'era', gender: 'gender usage', theme: 'theme' } as Record<keyof NameFilters, string>

export function NameGenerator({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<NameFilters>({ part: 'first', origin: '', era: '', gender: '', theme: '' })
  const [results, setResults] = useState<NameResult[] | null>(null)
  const [shownEra, setShownEra] = useState('')
  const [relaxed, setRelaxed] = useState<{ note: string; undo: NameFilters } | null>(null)
  const generate = (next: NameFilters, previous = results) => { setShownEra(next.era); setResults(generateNames(next, 8, new Set(previous?.map(result => result.text)))) }
  // A filter change regenerates shown names right away, so old output never sits under new filters.
  const change = (key: keyof NameFilters, value: string) => {
    const { filters: next, cleared } = relax({ ...filters, [key]: value }, key, KEYS, countNames)
    setRelaxed(cleared.length ? { note: `Nothing matched, so we cleared ${cleared.map(k => NAMES_OF[k]).join(' and ')}.`, undo: filters } : null)
    setFilters(next)
    if (results) generate(next, null)
  }
  const total = countNames(filters)
  const select = (key: keyof NameFilters, text: string, values: [string, string][]) => <FilterSelect label={text} value={filters[key]} options={values} counts={optionCounts(filters, key, values.map(([value]) => value), countNames)} onChange={value => change(key, value)} />
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby="name-gen-title"><h3 id="name-gen-title">Name generator</h3>
    <p className="field-help">Origins describe where a name is used or attested, not anyone's ethnicity. Gender is a usage label and applies to given names only. Names marked invented are original, not attested; “works for” means a name suits that era without being recorded in it.</p>
    <div className="rd-tool-filters">
      <FilterSelect label="Kind" value={filters.part} options={[['first', 'Given name'], ['last', 'Family name'], ['full', 'Full name']]} counts={optionCounts(filters, 'part', ['first', 'last', 'full'], countNames)} onChange={value => change('part', value)} any={false} />
      {select('origin', 'Origin or style', ORIGINS.map(origin => [origin.id, origin.label]))}
      {select('era', 'Era', ERAS.map(era => [era, label(era)]))}
      {select('gender', 'Gender usage', GENDERS.map(gender => [gender, label(gender)]))}
      {select('theme', 'Theme', THEMES.map(theme => [theme, label(theme)]))}
    </div>
    <p className="field-help" aria-live="polite">{total} {total === 1 ? 'name matches' : 'names match'} · {depth(total, 24, 100)} pool</p>
    {relaxed && <p role="status">{relaxed.note} <button type="button" className="secondary-button" onClick={() => { setFilters(relaxed.undo); setRelaxed(null); setResults(null) }}>Undo</button></p>}
    <div className="actions"><button type="button" onClick={() => generate(filters)}>Generate names</button></div>
    <div role="status">{results && <ul className="rd-name-list" aria-label="Generated names">{results.map(result => <li key={result.key}><button type="button" className="secondary-button" onClick={() => copy(result.text, `${result.text} copied.`)}>{result.text}{result.parts.some(part => part.nativeScript) && <span lang={result.parts[0].origin === 'ancient-greek' ? 'grc' : undefined} className="rd-name-native"> {result.parts.map(part => part.nativeScript ?? part.name).join(' ')}</span>}{result.parts.some(part => part.fictionalStyle) ? <span className="rd-name-native"> · invented</span> : shownEra && !result.parts.every(part => part.eras.includes(shownEra)) && <span className="rd-name-native"> · works for {label(shownEra).toLowerCase()}</span>}</button>{result.parts.length === 1 && result.parts[0].meaning && <small className="field-help"> “{result.parts[0].meaning}”</small>}</li>)}</ul>}</div>
    <details className="rd-credits"><summary>Name sources</summary><ul>{SOURCES.map(([id, source]) => <li key={id}>{source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.credit}</a> : source.credit}, {source.licenseUrl ? <a href={source.licenseUrl} target="_blank" rel="noopener noreferrer">{source.license}</a> : source.license}. {source.changes}</li>)}</ul></details>
  </section>
}
