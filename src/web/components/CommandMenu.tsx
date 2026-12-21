import { useEffect, useMemo, useRef, useState } from 'react'
import { useNativeDialog } from '../lib/dialog'
import { api } from '../lib/api'

// Command menu (Ctrl/⌘K). A filter box plus a list of destinations/actions,
// with live matches across threads and characters as you type.
// Navigates via hash routes so the existing router picks them up.
type Command = { id: string; label: string; route: string }
type ThreadHit = { id: string; title: string; characterName: string; partnerLabel: string | null; starterId: string }
type CharacterHit = { id: string; name: string }

export default function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [threads, setThreads] = useState<ThreadHit[]>([])
  const [characters, setCharacters] = useState<CharacterHit[]>([])
  useNativeDialog(dialogRef, open)

  const commands: Command[] = useMemo(() => [
    { kind: 'route', id: 'dashboard', label: 'Home', route: 'dashboard' },
    { kind: 'route', id: 'add-thread', label: 'Add thread', route: 'quick-add' },
    { kind: 'route', id: 'add-character', label: 'Add character', route: 'characters?add=1' },
    { kind: 'route', id: 'parking-lot', label: 'Notebook', route: 'parking-lot' },
    { kind: 'route', id: 'characters', label: 'Characters', route: 'characters' },
    { kind: 'route', id: 'activity', label: 'Tumblr activity', route: 'activity' },
    { kind: 'route', id: 'archived', label: 'Archived threads', route: 'dashboard?archivedOnly=true' },
    { kind: 'route', id: 'planner', label: 'Character ideas', route: 'planner' },
    { kind: 'route', id: 'tools', label: 'Writing tools', route: 'tools' },
    { kind: 'route', id: 'goals', label: 'Writing goals', route: 'goals' },
    { kind: 'route', id: 'connections', label: 'Connected accounts', route: 'connections' },
    { kind: 'route', id: 'settings', label: 'Settings', route: 'settings' },
    { kind: 'route', id: 'roadmap', label: "What's coming", route: 'roadmap' },
    { kind: 'route', id: 'support', label: 'Help & feedback', route: 'support' },
  ], [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? commands.filter(c => c.label.toLowerCase().includes(q)) : commands
  }, [commands, query])

  const threadHits = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return threads.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.characterName.toLowerCase().includes(q) ||
      (t.partnerLabel && t.partnerLabel.toLowerCase().includes(q))
    )
  }, [threads, query])

  const characterHits = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return characters.filter(c => c.name.toLowerCase().includes(q))
  }, [characters, query])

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
    api<{ branches: { id: string; title: string; characterName: string; partnerLabel: string | null; starterId: string }[] }>('/inbox?q=')
      .then(inbox => { if (!cancelled) setThreads(inbox.branches) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [open])

  if (!open) return null

  function activate(command: Command) {
    window.location.hash = '#' + command.route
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
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(a => Math.min(a + 1, filtered.length - 1)); return }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActive(a => Math.max(a - 1, 0)); return }
    if (event.key === 'Enter') {
      event.preventDefault()
      const command = filtered[active]
      if (command) activate(command)
      return
    }
  }

  return (
    <dialog ref={dialogRef} className="modal-overlay command-overlay" aria-label="Command menu" onKeyDown={trapDialogTab} onCancel={event => { event.preventDefault(); dismiss() }} onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      <div className="modal-card command-card" onClick={e => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="command-input"
          aria-label="Search commands"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={filtered[active] ? `command-${filtered[active].id}` : undefined}
          value={query}
          placeholder="Search / commands"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <ul id="command-list" className="command-list" role="listbox" aria-label="Commands">
          {filtered.map((command, index) => (
            <li key={command.id} id={`command-${command.id}`} role="option" aria-selected={index === active}
              className={'command-item' + (index === active ? ' command-item-active' : '')}
              onMouseEnter={() => setActive(index)}
              onClick={() => activate(command)}>
              {command.label}
            </li>
          ))}
          {query.trim() && threadHits.length > 0 && (
            <>
              <li role="separator" aria-label="Threads" className="command-group">Threads</li>
              {threadHits.map((t, index) => (
                <li key={`t-${t.id}`} id={`command-t-${t.id}`} role="option"
                  className={'command-item' + (false ? ' command-item-active' : '')}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => { window.location.hash = `#starter/${t.starterId}`; dismiss() }}>
                  {t.title}
                  <span className="command-meta">{t.characterName} · {t.partnerLabel ?? 'Writing partner'}</span>
                </li>
              ))}
            </>
          )}
          {query.trim() && characterHits.length > 0 && (
            <>
              <li role="separator" aria-label="Characters" className="command-group">Characters</li>
              {characterHits.map((c, index) => (
                <li key={`c-${c.id}`} id={`command-c-${c.id}`} role="option"
                  className={'command-item' + (false ? ' command-item-active' : '')}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => { window.location.hash = `#character/${c.id}`; dismiss() }}>
                  {c.name}
                </li>
              ))}
            </>
          )}
          {filtered.length === 0 && !threadHits.length && !characterHits.length && query.trim() && <li className="command-empty">No matching commands</li>}
        </ul>
      </div>
    </dialog>
  )
}

