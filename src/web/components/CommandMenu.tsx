import { Fragment, useEffect, useRef, useState } from 'react'
import { useNativeDialog } from '../lib/dialog'
import { api } from '../lib/api'
import ThreadTitle from './ThreadTitle'

// Command menu (Ctrl/⌘K). A filter box plus a list of destinations/actions,
// with live matches across threads and characters as you type.
// Navigates via hash routes so the existing router picks them up.
type Hit = { id: string; label: string; route: string; also?: string; meta?: string; group?: string }
type ThreadHit = { id: string; title: string; characterName: string; partnerLabel: string | null; partnerMuses?: string[]; starterId: string }
type CharacterHit = { id: string; name: string }

const keepInView = (row: HTMLLIElement | null) => row?.scrollIntoView({ block: 'nearest' })
// also: what people call things that live inside a page.
const COMMANDS: Hit[] = [
  { id: 'dashboard', label: 'Home', route: 'dashboard' },
  { id: 'add-thread', label: 'Add thread', route: 'quick-add' },
  { id: 'add-character', label: 'Add character', route: 'characters?add=1' },
  { id: 'parking-lot', label: 'Notebook', route: 'parking-lot' },
  { id: 'characters', label: 'Characters', route: 'characters' },
  { id: 'activity', label: 'Tumblr activity', route: 'activity' },
  { id: 'archived', label: 'Archived threads', route: 'dashboard?archivedOnly=true' },
  { id: 'finished', label: 'Finished threads', route: 'dashboard?finishedOnly=true', also: 'completed done ended' },
  { id: 'planner', label: 'Character ideas', route: 'planner' },
  { id: 'tools', label: 'Writing tools', route: 'tools', meta: 'Prompts, names, dice, counters', also: 'prompt deck name generator dice coin word count case converter fancy text symbols' },
  { id: 'focus', label: 'Focus timer', route: 'tools/focus' },
  { id: 'sprints', label: 'Timed writing', route: 'tools/sprints', also: 'sprint' },
  { id: 'goals', label: 'Writing goals', route: 'goals' },
  { id: 'connections', label: 'Connected accounts', route: 'connections', also: 'tumblr blog' },
  { id: 'settings', label: 'Settings', route: 'settings', also: 'theme motion density dark mode' },
  { id: 'roadmap', label: "What's coming", route: 'roadmap' },
  { id: 'support', label: 'Help & feedback', route: 'support', also: 'bug report' },
]

export default function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [threads, setThreads] = useState<ThreadHit[]>([])
  const [characters, setCharacters] = useState<CharacterHit[]>([])
  useNativeDialog(dialogRef, open)

  const q = query.trim().toLowerCase()
  const has = (...texts: (string | null | undefined)[]) => texts.some(text => text?.toLowerCase().includes(q))
  // One list, so the arrow keys, Enter and the pointer all reach every kind of result.
  const hits: Hit[] = [
    ...COMMANDS.filter(command => has(command.label, command.also)),
    ...(q ? threads.filter(t => has(t.title, t.characterName, t.partnerLabel, ...t.partnerMuses ?? [])).map(t => ({ id: `t-${t.id}`, label: t.title, meta: `${t.characterName} · ${t.partnerLabel ?? 'Writing partner'}`, route: `starter/${t.starterId}`, group: 'Threads' })) : []),
    ...(q ? characters.filter(c => has(c.name)).map(c => ({ id: `c-${c.id}`, label: c.name, route: `character/${c.id}`, group: 'Characters' })) : []),
  ]

  // Keep the highlight in range when the filter changes.
  useEffect(() => { setActive(0) }, [query])

  // Focus the input on open.
  useEffect(() => { if (open) inputRef.current?.focus() }, [open])

  // Seed live results from cache so the first open is instant, then refresh.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    api<{ id: string; name: string }[]>('/characters')
      .then(options => { if (!cancelled) setCharacters(options) })
      .catch(() => undefined)
    api<{ branches: ThreadHit[] }>('/inbox?q=')
      .then(inbox => { if (!cancelled) setThreads(inbox.branches) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [open])

  if (!open) return null

  function activate(hit: Hit) {
    window.location.hash = '#' + hit.route
    dismiss()
  }

  function dismiss() { dialogRef.current?.close(); onClose() }

  function trapDialogTab(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const dialog = dialogRef.current
    if (!dialog) return
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
    )).filter(element => element.getClientRects().length > 0)
    if (!focusable.length) { event.preventDefault(); return }

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault()
      first.focus()
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(a => Math.min(a + 1, hits.length - 1)); return }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActive(a => Math.max(a - 1, 0)); return }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (hits[active]) activate(hits[active])
      return
    }
  }

  return (
    <dialog ref={dialogRef} className="modal-overlay command-overlay" aria-label="Command menu" onKeyDown={trapDialogTab} onCancel={event => { event.preventDefault(); dismiss() }} onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      <div className="modal-card command-card" onClick={e => e.stopPropagation()}>
        <label className="rd-command-label" htmlFor="command-input">Search pages, threads and characters</label>
        <input
          id="command-input"
          ref={inputRef}
          className="command-input"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={hits[active] ? `command-${hits[active].id}` : undefined}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <ul id="command-list" className="command-list" role="listbox" aria-label="Commands">
          {hits.map((hit, index) => <Fragment key={hit.id}>
            {hit.group && hit.group !== hits[index - 1]?.group && <li role="presentation" className="command-group">{hit.group}</li>}
            <li id={`command-${hit.id}`} role="option" aria-selected={index === active} ref={index === active ? keepInView : undefined}
              className={'command-item' + (index === active ? ' command-item-active' : '')}
              onMouseEnter={() => setActive(index)}
              onClick={() => activate(hit)}>
              <ThreadTitle title={hit.label} />{hit.meta && <span className="command-meta">{hit.meta}</span>}
            </li>
          </Fragment>)}
          {!hits.length && <li className="command-empty" role="presentation">Nothing matches "{query.trim()}". Try a page, a thread title or a character's name.</li>}
        </ul>
      </div>
    </dialog>
  )
}

