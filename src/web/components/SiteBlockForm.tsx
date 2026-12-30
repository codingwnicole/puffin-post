import { useState, type ReactNode } from 'react'
import type { ProfileSection } from '../../shared/character-profile'
import { SITE_STICKERS, type BadgeStyle, type CharacterSite, type LetterDress, type MessageCarrier, type SiteBlock } from '../../shared/character-site'
import { pagesInOrder, swap, webAddress } from '../lib/site-edit'
import { MoveButtons, PictureField, SelectField, TextField, type Pictures } from './SiteFields'

const BADGES: [BadgeStyle, string][] = [['candy', 'Blinkie'], ['ink', 'Stamp'], ['spark', 'Sparkle'], ['crest', 'Ribbon'], ['plate', 'Metal plate']]
const CARRIERS: [MessageCarrier, string][] = [['phone', 'A phone'], ['notes', 'Passed notes'], ['letters', 'Letters'], ['telegram', 'Telegrams'], ['mirror', 'An enchanted mirror'], ['comms', 'Ship’s comms'], ['radio', 'The radio']]
const DRESSES: [LetterDress, string][] = [['envelope', 'Envelope'], ['sealed', 'Wax-sealed page'], ['scroll', 'Scroll'], ['telegram', 'Telegram'], ['datafile', 'Data file']]

/** The same few fields, over and over: rows can be added up to a limit, moved and taken away. */
function Rows<T>({ items, max, noun, blank, focus, onChange, children }: { items: T[]; max: number; noun: string; blank: NoInfer<T>; focus: (id: string) => void; onChange: (items: T[], group?: string) => void; children: (item: T, change: (next: T, field: string) => void) => ReactNode }) {
  const name = noun[0].toUpperCase() + noun.slice(1)
  return <>
    {/* Rows have no ids. Counting them into the key gives each a fresh start when one is taken away. */}
    {items.map((item, at) => <fieldset key={`${items.length}-${at}`} className="rd-site-row" id={`row-${at}`}>
      <legend>{name} {at + 1}</legend>
      <div className="rd-site-row-tools">
        {items.length > 1 && <MoveButtons id={`row-${at}`} name={`${noun} ${at + 1}`} first={at === 0} last={at === items.length - 1} onMove={by => { onChange(swap(items, at, at + by)); focus(`${by < 0 ? 'up' : 'down'}-row-${at + by}`) }} />}
        <button type="button" className="text-button" aria-label={`Remove ${noun} ${at + 1}`} onClick={() => { onChange(items.filter((_, index) => index !== at)); focus('add-row') }}>Remove</button>
      </div>
      {children(item, (next, field) => onChange(items.map((old, index) => index === at ? next : old), `${field}${at}`))}
    </fieldset>)}
    <button type="button" id="add-row" className="secondary-button" disabled={items.length >= max} onClick={() => { onChange([...items, blank]); focus(`row-${items.length}`) }}>Add a {noun}</button>
    <p className="field-help">{items.length >= max ? `That’s all ${max} that fit here.` : `${items.length} of ${max}`}</p>
  </>
}

function AddressField({ label, value, onChange, nowhere }: { label: string; value: string; nowhere: string; onChange: (link: string) => void }) {
  const [typed, setTyped] = useState(value)
  const [left, setLeft] = useState(false)
  if (webAddress(value) !== webAddress(typed)) setTyped(value) // Undo changed it from outside
  const wrong = left && typed.trim() !== '' && !webAddress(typed)
  return <>
    <label className="rd-site-field">{label}<input inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="ko-fi.com/yourname" value={typed} aria-invalid={wrong || undefined}
      onChange={event => { setTyped(event.target.value); setLeft(false); onChange(webAddress(event.target.value)) }}
      onBlur={() => { setLeft(true); setTyped(webAddress(typed) || typed) }} /></label>
    {wrong && <p role="alert">That doesn’t look like a web address, so {nowhere}. Try copying it from your browser’s address bar.</p>}
  </>
}

/** The fields of one piece. `section` draws the form of a saved section, `music` the one for the playlist and tracks; `focus` names the control to go to after a list changed. */
export default function SiteBlockForm({ block, site, open, pictures, section, music, focus, onChange }: { music: ReactNode; block: SiteBlock; site: CharacterSite; open: Set<string>; pictures: Pictures; section: (key: ProfileSection) => ReactNode; focus: (id: string) => void; onChange: (block: SiteBlock, group?: string) => void }) {
  const fields = () => {
    switch (block.kind) {
      case 'note': return <TextField label="Words" rows={8} max={1500} value={block.text} onChange={text => onChange({ ...block, text }, 'text')} />
      case 'facts': return <Rows items={block.rows} max={8} noun="line" blank={{ label: '', value: '' }} focus={focus} onChange={(rows, group) => onChange({ ...block, rows }, group)}>
        {(row, change) => <>
          <TextField label="Label" max={40} value={row.label} onChange={label => change({ ...row, label }, 'label')} />
          <TextField label="Answer" max={120} value={row.value} onChange={value => change({ ...row, value }, 'value')} />
        </>}
      </Rows>
      case 'badges': return <Rows items={block.items} max={16} noun="badge" blank={{ text: '', style: block.items.at(-1)?.style ?? 'ink' }} focus={focus} onChange={(items, group) => onChange({ ...block, items }, group)}>
        {(item, change) => <>
          <TextField label="Words" max={28} value={item.text} onChange={text => change({ ...item, text }, 'text')} />
          <SelectField label="Made of" value={item.style} options={BADGES} onChange={style => change({ ...item, style }, 'style')} />
        </>}
      </Rows>
      case 'buttons': return <Rows items={block.items} max={12} noun="button" blank={{ text: '', pageId: '', link: '' }} focus={focus} onChange={(items, group) => onChange({ ...block, items }, group)}>
        {(item, change) => {
          const page = site.pages.find(page => page.id === item.pageId)
          return <>
            <TextField label="Words on the button" max={40} value={item.text} onChange={text => change({ ...item, text }, 'text')} />
            <SelectField label="Goes to" value={page?.id ?? ''} options={[['', 'A web address'], ...pagesInOrder(site).map(page => [page.id, `${page.under ? '– ' : ''}${page.name}`] as const)]}
              onChange={pageId => change({ ...item, pageId, link: '' }, 'pageId')} />
            {page ? !open.has(page.id) && <p className="field-help">“{page.name}” is still empty, so visitors won’t see this button yet.</p>
              : <>{item.pageId && !item.link && <p role="alert">The page this button went to is gone. Choose another place for it.</p>}
                <AddressField label="Web address" nowhere="this button has nowhere to go yet" value={item.link} onChange={link => change({ ...item, pageId: '', link }, 'link')} /></>}
          </>
        }}
      </Rows>
      case 'moments': return <Rows items={block.rows} max={20} noun="moment" blank={{ when: '', text: '' }} focus={focus} onChange={(rows, group) => onChange({ ...block, rows }, group)}>
        {(row, change) => <>
          <TextField label="When" max={60} value={row.when} onChange={when => change({ ...row, when }, 'when')} help="A date, or words like “the third winter”." />
          <TextField label="What happened" rows={3} max={400} value={row.text} onChange={text => change({ ...row, text }, 'text')} />
        </>}
      </Rows>
      case 'sliders': return <Rows items={block.rows} max={10} noun="slider" blank={{ left: '', right: '', value: 5 }} focus={focus} onChange={(rows, group) => onChange({ ...block, rows }, group)}>
        {(row, change) => <>
          <TextField label="One end" max={40} value={row.left} onChange={left => change({ ...row, left }, 'left')} help="Like “messy”." />
          <TextField label="The other end" max={40} value={row.right} onChange={right => change({ ...row, right }, 'right')} help="Like “tidy”." />
          <label className="rd-site-field">Where they are between the two<input type="range" min={0} max={10} value={row.value} aria-valuetext={`${row.value} out of 10 towards ${row.right || 'the other end'}`} onChange={event => change({ ...row, value: Number(event.target.value) }, 'value')} /></label>
        </>}
      </Rows>
      case 'people': return <Rows items={block.people} max={24} noun="person" blank={{ name: '', role: '', note: '', link: '', pictureId: '' }} focus={focus} onChange={(people, group) => onChange({ ...block, people }, group)}>
        {(person, change) => <>
          <TextField label="Name" max={80} value={person.name} onChange={name => change({ ...person, name }, 'name')} />
          <TextField label="Who they are to them" max={60} value={person.role} onChange={role => change({ ...person, role }, 'role')} />
          <TextField label="A few words" rows={3} max={400} value={person.note} onChange={note => change({ ...person, note }, 'note')} />
          <PictureField label="Picture" value={person.pictureId} pictures={pictures} onChange={pictureId => change({ ...person, pictureId }, 'pictureId')} />
          <AddressField label="Link to their page (optional)" nowhere="their name isn’t a link yet" value={person.link} onChange={link => change({ ...person, link }, 'link')} />
        </>}
      </Rows>
      case 'snapshots': return <Rows items={block.pictures} max={12} noun="picture" blank={{ pictureId: '', caption: '' }} focus={focus} onChange={(pictures, group) => onChange({ ...block, pictures }, group)}>
        {(picture, change) => <>
          <PictureField label="Picture" value={picture.pictureId} pictures={pictures} start={!picture.pictureId} onChange={pictureId => change({ ...picture, pictureId }, 'pictureId')} />
          <TextField label="Caption (optional)" max={120} value={picture.caption} onChange={caption => change({ ...picture, caption }, 'caption')} help="Also read aloud to people who can’t see the picture." />
        </>}
      </Rows>
      case 'pockets': return <>
        <datalist id="site-emoji">{SITE_STICKERS.map(emoji => <option key={emoji} value={emoji} />)}</datalist>
        <Rows items={block.items} max={16} noun="thing" blank={{ icon: '', name: '', note: '' }} focus={focus} onChange={(items, group) => onChange({ ...block, items }, group)}>
          {(item, change) => <>
            <TextField label="Emoji" max={8} list="site-emoji" value={item.icon} onChange={icon => change({ ...item, icon }, 'icon')} />
            <TextField label="What it is" max={60} value={item.name} onChange={name => change({ ...item, name }, 'name')} />
            <TextField label="Why they carry it" max={160} value={item.note} onChange={note => change({ ...item, note }, 'note')} />
          </>}
        </Rows>
      </>
      case 'messages': return <>
        <TextField label="Who they’re talking to" max={60} value={block.with} onChange={next => onChange({ ...block, with: next }, 'with')} />
        <SelectField label="Carried by" value={block.carrier} options={CARRIERS} onChange={carrier => onChange({ ...block, carrier })} />
        <Rows items={block.lines} max={30} noun="message" blank={{ from: block.lines.at(-1)?.from === 'them' ? 'me' : 'them', when: '', text: '' }} focus={focus} onChange={(lines, group) => onChange({ ...block, lines }, group)}>
          {(line, change) => <>
            <SelectField label="From" value={line.from} options={[['them', block.with.trim() || 'The other person'], ['me', pictures.name]]} onChange={from => change({ ...line, from }, 'from')} />
            <TextField label="Message" rows={2} max={400} value={line.text} onChange={text => change({ ...line, text }, 'text')} />
            <TextField label="When (optional)" max={40} value={line.when} onChange={when => change({ ...line, when }, 'when')} />
          </>}
        </Rows>
      </>
      case 'letter': return <>
        <SelectField label="It looks like" value={block.dress} options={DRESSES} onChange={dress => onChange({ ...block, dress })} />
        <TextField label="Words on the outside" max={80} value={block.label} onChange={label => onChange({ ...block, label }, 'label')} help="Like “To be opened if I don’t come back”." />
        <TextField label="The letter" rows={10} max={4000} value={block.text} onChange={text => onChange({ ...block, text }, 'text')} />
      </>
      case 'music': return <><p>The theme song comes from their trading card. <a href={`#character/${pictures.characterId}`}>Change it on {pictures.name}’s page</a></p>{music}</>
      case 'card': return <p>Shows {pictures.name}’s trading card. <a href={`#character/${pictures.characterId}`}>Change it on {pictures.name}’s page</a></p>
      case 'section': return section(block.section)
    }
  }
  return <div className="rd-site-form">
    <TextField label="Title (optional)" max={60} value={block.title} onChange={title => onChange({ ...block, title }, 'title')} />
    {fields()}
  </div>
}
