import { useState } from 'react'
import type { CharacterSite, SitePage } from '../../shared/character-site'
import { lostButtons, MENU_LIMIT, menuPages, movePage, newPage, PAGE_LIMIT, pagesInOrder, putUnder, removePage, siblings, updatePage, type PageStart } from '../lib/site-edit'
import { Fold, MoveButtons, NameField, SelectField, TextField } from './SiteFields'

const STARTS: [PageStart, string][] = [['Empty', 'Nothing yet'], ['Rules', 'Rules'], ['Cast', 'The people in their life'], ['Story', 'Their story'], ['Gallery', 'Pictures']]

/** The pages of the site: their order, what sits under what, and the front door. `focus` names the control to return to once the list has moved. */
export default function SitePages({ site, open, onChange, onOpen, onDoor, say, focus }: {
  site: CharacterSite; open: Set<string>; onChange: (site: CharacterSite, group?: string) => void
  onOpen: (pageId: string) => void; onDoor: () => void; say: (words: string) => void; focus: (id: string) => void
}) {
  const [name, setName] = useState(''), [start, setStart] = useState<PageStart>('Empty')
  const menu = menuPages(site), hidden = pagesInOrder(site).filter(page => !open.has(page.id))
  const full = site.pages.length >= PAGE_LIMIT ? `A site can have ${PAGE_LIMIT} pages, and this one does.`
    : menu.length >= MENU_LIMIT ? `The menu holds ${MENU_LIMIT} pages. Put one under another to make room.` : ''

  function add() {
    const page = newPage(name, start, site.world)
    onChange({ ...site, pages: [...site.pages, page] })
    setName(''); setStart('Empty'); onOpen(page.id)
  }
  function remove(page: SitePage) {
    const next = removePage(site, page.id), heir = site.pages.find(other => other.under === page.id)
    const lost = lostButtons(next).filter(button => !lostButtons(site).some(old => old.page.id === button.page.id && old.text === button.text))
    onChange(next)
    say([`“${page.name}” is gone. Undo brings it back.`, heir && `“${heir.name}” took its place in the menu.`,
      lost.length && `${lost.map(button => `The button “${button.text}” on “${button.page.name}”`).join(' and ')} now ${lost.length === 1 ? 'goes' : 'go'} nowhere.`].filter(Boolean).join(' '))
    focus('site-panel')
  }

  const row = (page: SitePage) => {
    const group = siblings(site, page), at = group.indexOf(page)
    const homes = menu.filter(top => top !== page), toMenu = page.under !== null && menu.length >= MENU_LIMIT
    return <li key={page.id}>
      <div className="rd-site-line">
        <button type="button" className="rd-site-open" onClick={() => onOpen(page.id)}><strong>{page.name}</strong><small>{open.has(page.id) ? `${page.blocks.length} ${page.blocks.length === 1 ? 'piece' : 'pieces'}` : 'Hidden while empty'}</small></button>
        <MoveButtons id={page.id} name={page.name} first={at === 0} last={at === group.length - 1} onMove={by => { onChange(movePage(site, page.id, by)); focus(`${by < 0 ? 'up' : 'down'}-${page.id}`) }} />
      </div>
      <details className="rd-site-more"><summary aria-label={`More for ${page.name}`}>More</summary><div>
        <NameField label="Page name" max={24} value={page.name} onChange={next => onChange(updatePage(site, page.id, { name: next }), `name-${page.id}`)} />
        {(homes.length > 0 || page.under) && <label className="rd-site-field">Put this under
          <select id={`under-${page.id}`} value={page.under ?? ''} onChange={event => { onChange(putUnder(site, page.id, event.target.value || null)); focus(`under-${page.id}`) }}>
            <option value="" disabled={toMenu}>Nothing, it’s in the menu</option>
            {homes.map(top => <option key={top.id} value={top.id}>{top.name}</option>)}
          </select>
          {toMenu && <span className="field-help">The menu is full, so it can’t go back there yet.</span>}
        </label>}
        <button type="button" className="text-button" aria-label={`Remove ${page.name}`} disabled={site.pages.length === 1} onClick={() => remove(page)}>Remove page</button>
        {site.pages.length === 1 && <p className="field-help">A site needs at least one page.</p>}
      </div></details>
    </li>
  }

  return <>
    <ul className="rd-site-list" aria-label="Pages">{menu.flatMap(top => {
      const under = site.pages.filter(page => page.under === top.id)
      return [row(top), ...(under.length ? [<li key={`${top.id}-under`} className="rd-site-under"><ul aria-label={`Under ${top.name}`}>{under.map(row)}</ul></li>] : [])]
    })}</ul>
    {hidden.length > 0 && <p className="field-help">Visitors can’t see {hidden.map(page => `“${page.name}”`).join(', ')} yet, because {hidden.length === 1 ? 'it’s' : 'they’re'} empty.</p>}
    <Fold title="Add a page">{() => <form className="rd-site-form" onSubmit={event => { event.preventDefault(); if (!full) add() }}>
      <TextField label="Name (optional)" max={24} value={name} onChange={setName} />
      <SelectField label="Start it with" value={start} options={STARTS} onChange={setStart} help={start === 'Empty' ? undefined : 'Empty pieces with titles, ready for your words.'} />
      <button type="submit" className="secondary-button" disabled={Boolean(full)}>Add this page</button>
      {full && <p className="field-help">{full}</p>}
    </form>}</Fold>
    <div className="rd-site-door">
      <label className="rd-site-check"><input type="checkbox" checked={site.door !== ''} onChange={event => { onChange({ ...site, door: event.target.checked ? 'come in' : '' }); if (event.target.checked) onDoor() }} />Start with a front door</label>
      <p className="field-help">Visitors see their picture and name first, with one button to go inside.</p>
      {site.door && <>
        <NameField label="Words on the button" max={24} value={site.door} onChange={door => onChange({ ...site, door }, 'door')} />
        <button type="button" className="text-button" onClick={onDoor}>Show the front door</button>
      </>}
    </div>
  </>
}
