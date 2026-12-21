import { useState } from 'react'
import { ERAS, GENDERS, ORIGINS, THEMES, generateNames, type NameFilters, type NameResult } from '../lib/name-generator'
import { label } from '../lib/prompt-deck'
import sources from '../data/sources.json'

type Source = { title: string; url?: string; license: string; licenseUrl?: string; credit: string; changes: string }
const SOURCES = Object.entries(sources.sources as Record<string, Source>).filter(([id]) => id !== 'original-prompts')

export function NameGenerator({ copy }: { copy: (value: string, message: string) => void }) {
  const [filters, setFilters] = useState<NameFilters>({ part: 'first', origin: '', era: '', gender: '', theme: '' })
  const [results, setResults] = useState<NameResult[] | null>(null)
  const set = (key: keyof NameFilters) => (event: React.ChangeEvent<HTMLSelectElement>) => setFilters(current => ({ ...current, [key]: event.target.value }))
  const select = (key: keyof NameFilters, text: string, values: [string, string][], any = 'Any') => <label>{text}<select value={filters[key]} onChange={set(key)}><option value="">{any}</option>{values.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
  return <section className="tracking-card tool-card tool-card-wide" aria-labelledby="name-gen-title"><h3 id="name-gen-title">Name generator</h3>
    <p className="field-help">Origins describe where a name is used or attested, not anyone's ethnicity. Gender is a usage label and applies to given names only.</p>
    <div className="rd-tool-filters">
      <label>Kind<select value={filters.part} onChange={set('part')}><option value="first">Given name</option><option value="last">Family name</option><option value="full">Full name</option></select></label>
      {select('origin', 'Origin or style', ORIGINS.map(origin => [origin.id, origin.label]))}
      {select('era', 'Era', ERAS.map(era => [era, label(era)]))}
      {select('gender', 'Gender usage', GENDERS.map(gender => [gender, label(gender)]))}
      {select('theme', 'Theme', THEMES.map(theme => [theme, label(theme)]))}
    </div>
    <div className="actions"><button type="button" onClick={() => setResults(generateNames(filters))}>Generate names</button></div>
    <div role="status">{results && (results.length
      ? <ul className="rd-name-list" aria-label="Generated names">{results.map(result => <li key={result.key}><button type="button" className="secondary-button" onClick={() => copy(result.text, `${result.text} copied.`)}>{result.text}{result.parts.some(part => part.nativeScript) && <span lang={result.parts[0].origin === 'ancient-greek' ? 'grc' : undefined} className="rd-name-native"> {result.parts.map(part => part.nativeScript ?? part.name).join(' ')}</span>}</button>{result.parts.length === 1 && result.parts[0].meaning && <small className="field-help"> “{result.parts[0].meaning}”</small>}</li>)}</ul>
      : <p>No names match all of these. Try fewer filters: the list is a starter set and some combinations, like ancient family names, don't exist in it.</p>)}</div>
    <details className="rd-credits"><summary>Name sources</summary><ul>{SOURCES.map(([id, source]) => <li key={id}>{source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.credit}</a> : source.credit}, {source.licenseUrl ? <a href={source.licenseUrl} target="_blank" rel="noopener noreferrer">{source.license}</a> : source.license}. {source.changes}</li>)}</ul></details>
  </section>
}
