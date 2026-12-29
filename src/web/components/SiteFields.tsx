import { useState, type KeyboardEvent, type ReactNode } from 'react'
import Icon from './Icon'

/** Tabs with the usual keys: arrows move between them, Tab goes into the panel. */
export function Tabs<T extends string>({ label, tabs, value, onChange, panel }: { label: string; tabs: Record<T, string>; value: T; onChange: (tab: T) => void; panel: string }) {
  const keys = Object.keys(tabs) as T[]
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    const next = (keys.indexOf(value) + by + keys.length) % keys.length
    onChange(keys[next]); (event.currentTarget.children[next] as HTMLElement).focus()
  }
  return <div className="rd-editor-tabs" role="tablist" aria-label={label} onKeyDown={move}>
    {keys.map(key => <button key={key} type="button" role="tab" id={`site-tab-${key}`} aria-selected={key === value} aria-controls={panel} tabIndex={key === value ? 0 : -1} onClick={() => onChange(key)}>{tabs[key]}</button>)}
  </div>
}

/** A fold whose contents exist only while it is open, so closed ones cost nothing. */
export function Fold({ title, now, children, start = false }: { title: string; now?: string; children: () => ReactNode; start?: boolean }) {
  const [open, setOpen] = useState(start)
  return <details className="rd-site-fold" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span>{title}</span>{now && <small>{now}</small>}</summary>
    {open && <div>{children()}</div>}
  </details>
}

/** A name that can't be blank: while the box is empty the last one is kept, and it comes back when you leave the box. */
export function NameField({ label, value, max, onChange }: { label: string; value: string; max: number; onChange: (value: string) => void }) {
  const [blank, setBlank] = useState(false)
  return <label className="rd-site-field">{label}<input value={blank ? '' : value} maxLength={max} onBlur={() => setBlank(false)}
    onChange={event => { const next = event.target.value; setBlank(!next.trim()); if (next.trim()) onChange(next) }} /></label>
}

export const TextField = ({ label, value, max, onChange, rows, help }: { label: string; value: string; max: number; onChange: (value: string) => void; rows?: number; help?: string }) =>
  <label className="rd-site-field">{label}{rows
    ? <textarea rows={rows} value={value} maxLength={max} onChange={event => onChange(event.target.value)} />
    : <input value={value} maxLength={max} onChange={event => onChange(event.target.value)} />}{help && <span className="field-help">{help}</span>}</label>

export const SelectField = <T extends string>({ label, value, options, onChange, help }: { label: string; value: T; options: readonly (readonly [value: T, label: string])[]; onChange: (value: T) => void; help?: string }) =>
  <label className="rd-site-field">{label}<select value={value} onChange={event => onChange(event.target.value as T)}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>{help && <span className="field-help">{help}</span>}</label>

/** Up and down, named after what they move. */
export const MoveButtons = ({ id, name, first, last, onMove }: { id: string; name: string; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) => <span className="rd-site-moves">
  <button type="button" id={`up-${id}`} className="rd-site-move rd-tip" aria-label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)}><Icon name="chevron" /></button>
  <button type="button" id={`down-${id}`} className="rd-site-move rd-tip" aria-label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)}><Icon name="chevron" /></button>
</span>
