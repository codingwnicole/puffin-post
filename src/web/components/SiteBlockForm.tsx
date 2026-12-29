import { useState, type ReactNode } from 'react'
import type { BadgeStyle, CharacterSite, SiteBlock } from '../../shared/character-site'
import { pagesInOrder, webAddress } from '../lib/site-edit'
import { SelectField, TextField } from './SiteFields'

const BADGES: [BadgeStyle, string][] = [['candy', 'Blinkie'], ['ink', 'Stamp'], ['spark', 'Sparkle'], ['crest', 'Ribbon'], ['plate', 'Metal plate']]

/** The same few fields, over and over: rows can be added up to a limit and taken away. */
function Rows<T>({ items, max, noun, blank, onChange, children }: { items: T[]; max: number; noun: string; blank: T; onChange: (items: T[], group?: string) => void; children: (item: T, change: (next: T, field: string) => void) => ReactNode }) {
  const name = noun[0].toUpperCase() + noun.slice(1)
  return <>
    {/* Rows have no ids. Counting them into the key gives each a fresh start when one is taken away. */}
    {items.map((item, at) => <fieldset key={`${items.length}-${at}`} className="rd-site-row">
      <legend>{name} {at + 1}</legend>
      {children(item, (next, field) => onChange(items.map((old, index) => index === at ? next : old), `${field}${at}`))}
      <button type="button" className="text-button" aria-label={`Remove ${noun} ${at + 1}`} onClick={() => onChange(items.filter((_, index) => index !== at))}>Remove</button>
    </fieldset>)}
    <button type="button" className="secondary-button" disabled={items.length >= max} onClick={() => onChange([...items, blank])}>Add a {noun}</button>
    {items.length >= max && <p className="field-help">That’s all {max} that fit here.</p>}
  </>
}

function AddressField({ value, onChange }: { value: string; onChange: (link: string) => void }) {
  const [typed, setTyped] = useState(value)
  const [left, setLeft] = useState(false)
  if (webAddress(value) !== webAddress(typed)) setTyped(value) // Undo changed it from outside
  const wrong = left && typed.trim() !== '' && !webAddress(typed)
  return <>
    <label className="rd-site-field">Web address<input inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="ko-fi.com/yourname" value={typed} aria-invalid={wrong || undefined}
      onChange={event => { setTyped(event.target.value); setLeft(false); onChange(webAddress(event.target.value)) }}
      onBlur={() => { setLeft(true); setTyped(webAddress(typed) || typed) }} /></label>
    {wrong && <p role="alert">That doesn’t look like a web address, so this button has nowhere to go yet. Try copying it from your browser’s address bar.</p>}
  </>
}

/** The fields of one piece. Kinds without a form here get theirs in the next step. */
export default function SiteBlockForm({ block, site, open, onChange }: { block: SiteBlock; site: CharacterSite; open: Set<string>; onChange: (block: SiteBlock, group?: string) => void }) {
  const fields = () => {
    switch (block.kind) {
      case 'note': return <TextField label="Words" rows={8} max={1500} value={block.text} onChange={text => onChange({ ...block, text }, 'text')} />
      case 'facts': return <Rows items={block.rows} max={8} noun="line" blank={{ label: '', value: '' }} onChange={(rows, group) => onChange({ ...block, rows }, group)}>
        {(row, change) => <>
          <TextField label="Label" max={40} value={row.label} onChange={label => change({ ...row, label }, 'label')} />
          <TextField label="Answer" max={120} value={row.value} onChange={value => change({ ...row, value }, 'value')} />
        </>}
      </Rows>
      case 'badges': return <Rows items={block.items} max={16} noun="badge" blank={{ text: '', style: block.items.at(-1)?.style ?? 'ink' }} onChange={(items, group) => onChange({ ...block, items }, group)}>
        {(item, change) => <>
          <TextField label="Words" max={28} value={item.text} onChange={text => change({ ...item, text }, 'text')} />
          <SelectField label="Made of" value={item.style} options={BADGES} onChange={style => change({ ...item, style }, 'style')} />
        </>}
      </Rows>
      case 'buttons': return <Rows items={block.items} max={12} noun="button" blank={{ text: '', pageId: '', link: '' }} onChange={(items, group) => onChange({ ...block, items }, group)}>
        {(item, change) => {
          const page = site.pages.find(page => page.id === item.pageId)
          return <>
            <TextField label="Words on the button" max={40} value={item.text} onChange={text => change({ ...item, text }, 'text')} />
            <SelectField label="Goes to" value={page?.id ?? ''} options={[['', 'A web address'], ...pagesInOrder(site).map(page => [page.id, `${page.under ? '– ' : ''}${page.name}`] as const)]}
              onChange={pageId => change({ ...item, pageId, link: '' }, 'pageId')} />
            {page ? !open.has(page.id) && <p className="field-help">“{page.name}” is still empty, so visitors won’t see this button yet.</p>
              : <>{item.pageId && !item.link && <p role="alert">The page this button went to is gone. Choose another place for it.</p>}
                <AddressField value={item.link} onChange={link => change({ ...item, pageId: '', link }, 'link')} /></>}
          </>
        }}
      </Rows>
      default: return <p className="field-help">Coming in the next step</p>
    }
  }
  return <div className="rd-site-form">
    <TextField label="Title (optional)" max={60} value={block.title} onChange={title => onChange({ ...block, title }, 'title')} />
    {fields()}
  </div>
}
