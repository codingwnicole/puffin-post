import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { MOODBOARD_LIMIT } from '../../shared/embeds'
import { IMAGE_ACCEPT } from '../lib/uploads'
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
export function Fold({ title, now, children, start = false }: { title: string; now?: ReactNode; children: () => ReactNode; start?: boolean }) {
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

/** Long texts always say how much fits, short ones once they are nearly full. */
export function TextField({ label, value, max, onChange, rows, help, list }: { label: string; value: string; max: number; onChange: (value: string) => void; rows?: number; help?: string; list?: string }) {
  const id = useId(), count = rows || value.length >= max * .8
  const field = { value, maxLength: max, 'aria-describedby': count ? id : undefined, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }
  return <label className="rd-site-field">{label}{rows ? <textarea rows={rows} {...field} /> : <input list={list} {...field} />}{help && <span className="field-help">{help}</span>}
    {count && <span className="field-help" id={id} aria-hidden="true">{value.length.toLocaleString()} of {max.toLocaleString()} characters</span>}</label>
}

export const SelectField = <T extends string>({ label, value, options, onChange, help }: { label: string; value: T; options: readonly (readonly [value: T, label: string])[]; onChange: (value: T) => void; help?: string }) =>
  <label className="rd-site-field">{label}<select value={value} onChange={event => onChange(event.target.value as T)}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>{help && <span className="field-help">{help}</span>}</label>

/** Up and down, named after what they move. */
export const MoveButtons = ({ id, name, first, last, onMove }: { id: string; name: string; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) => <span className="rd-site-moves">
  <button type="button" id={`up-${id}`} className="rd-site-move rd-tip" aria-label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)}><Icon name="chevron" /></button>
  <button type="button" id={`down-${id}`} className="rd-site-move rd-tip" aria-label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)}><Icon name="chevron" /></button>
</span>

/** The character's moodboard, where every picture on the site comes from. */
export type Pictures = { ids: string[]; url: (id: string) => string | null; full: boolean; name: string; characterId: string; add: (file: File) => Promise<string> }

/** Adds a picture from the writer's device to the moodboard. `onAdded` isn't called once this has left the screen, so a slow upload can't undo newer work. */
export function UploadPicture({ pictures, onAdded }: { pictures: Pictures; onAdded: (id: string) => void }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  const latest = useRef<typeof onAdded | null>(null)
  useEffect(() => { latest.current = onAdded })
  useEffect(() => () => { latest.current = null }, [])
  async function upload(file: File) {
    setBusy(true); setProblem('')
    try { const id = await pictures.add(file); latest.current?.(id) } catch (problem) { setProblem((problem as Error).message) } finally { setBusy(false) }
  }
  if (pictures.full) return <p className="field-help">The moodboard holds {MOODBOARD_LIMIT}, and it’s full. <a href={`#character/${pictures.characterId}`}>Make room on {pictures.name}’s page</a></p>
  return <>
    <label className="button secondary-button rd-site-upload">{busy ? 'Uploading…' : 'Upload a picture'}<input type="file" className="visually-hidden" accept={IMAGE_ACCEPT} disabled={busy}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} /></label>
    <p className="field-help">JPG, PNG, WebP or GIF, up to 4 MB. It goes on {pictures.name}’s moodboard too.</p>
    <span className="visually-hidden" role="status">{busy ? 'Uploading…' : ''}</span>
    {problem && <p role="alert">{problem}</p>}
  </>
}

/** Chooses one picture. Folded away once there is one, so a long list of people stays short. */
export function PictureField({ label, value, pictures, onChange, start = false }: { label: string; value: string; pictures: Pictures; onChange: (id: string) => void; start?: boolean }) {
  const group = useId(), url = value && pictures.url(value)
  return <Fold title={label} now={url ? <img className="rd-site-thumb" src={url} alt="Chosen" /> : 'None yet'} start={start}>{() => <>
    {value && !url && <p role="alert">This picture is no longer on the moodboard, so nothing shows here. Choose another.</p>}
    <p className="field-help">Everyone can see the pictures you choose here once you publish.</p>
    {pictures.ids.length > 0 && <fieldset className="rd-site-pictures" aria-label={label}>
      {['', ...pictures.ids].map((id, at) => <label key={id}><input type="radio" name={group} aria-label={id ? `Picture ${at}` : 'No picture'} checked={id === (url ? value : '')} onChange={() => onChange(id)} />
        {id ? <img src={pictures.url(id)!} alt="" loading="lazy" /> : <span>None</span>}</label>)}
    </fieldset>}
    <UploadPicture pictures={pictures} onAdded={onChange} />
  </>}</Fold>
}
