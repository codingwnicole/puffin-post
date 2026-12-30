import { useEffect, useRef, useState } from 'react'
import { api, clearDraftLocal, restoreDraftJson, saveDraftLocal } from './api'

type Saved = { text: string; savedAt: string | null }
/** Stores the text if `base` is still what the server holds; otherwise answers with what it holds. */
type Send = (text: string, base: string | null) => Promise<{ saved: true; savedAt: string | null } | { saved: false } & Saved>
/** sent: saves that got no answer. The server may hold any one of them. */
type Local = { text: string; baseSavedAt: string | null; sent?: string[] }

const PAUSE_MS = 1500
export const MAX_REPLY = 100_000

// The latest draft opened for each key. Only it may write that key's local copy or save, so a slow save from
// a page already left can't touch newer words.
const drafts = new Map<string, { flush: () => Promise<boolean> }>()
const leaving = new Map<string, Promise<boolean>>()
const within3s = (work: Promise<boolean>) => Promise.race([work, new Promise<boolean>(done => setTimeout(done, 3000, false))])

/** The save started by leaving this draft's page. Read the draft after it, or the page would open on older text. */
export const draftSettled = (key: string) => within3s(leaving.get(key) ?? Promise.resolve(true))
/** Before signing out: false when some words could not be saved. */
export const saveDrafts = () => within3s(Promise.all([...drafts.values()].map(draft => draft.flush())).then(done => done.every(Boolean)))
/** After signing out: nothing more is written on this device. */
export const closeDrafts = () => drafts.clear()

/** One thread's reply text. */
export const useReplyDraft = (branchId: string, initial: { text: string; savedAt: string } | null) =>
  useDraft(`reply:${branchId}`, initial, (text, baseSavedAt) => api<Awaited<ReturnType<Send>>>(`/branches/${branchId}/draft`, 'PUT', { text, baseSavedAt }, { keepalive: true })
    .catch(problem => { throw text.length > MAX_REPLY ? new Error(`A reply can be up to ${MAX_REPLY.toLocaleString()} characters.`) : problem }))

/** Saves itself after a pause, one request at a time, and never replaces what was typed. `send` is kept from the first render. */
export function useDraft(key: string, initial: Saved | null, send: Send) {
  const [start] = useState(() => {
    const server: Saved = initial ?? { text: '', savedAt: null }, local = restoreDraftJson<Local>(key)
    if (!local) return { server, text: server.text, base: server.savedAt, conflict: null, sent: [] }
    const sent = local.sent ?? [], same = local.baseSavedAt === server.savedAt
    const ours = same || local.text === server.text || sent.includes(server.text)
    return { server, text: local.text, base: ours ? server.savedAt : local.baseSavedAt, conflict: ours ? null : server, sent: same ? sent : [] }
  })
  const [text, showText] = useState(start.text)
  const [state, setState] = useState<'saved' | 'unsaved' | 'saving' | 'error'>(start.text === start.server.text ? 'saved' : 'unsaved')
  const [error, setError] = useState('')
  const [conflict, showConflict] = useState<Saved | null>(start.conflict)
  // The live values: a save that ends late must see the words typed since, not those of its own render.
  const live = useRef({
    text: start.text, stored: start.server.text, base: start.base, conflict: start.conflict,
    sent: start.sent, running: null as Promise<boolean> | null, timer: 0, flush,
  }).current

  const current = () => drafts.get(key) === live
  const keepLocal = () => { if (current()) saveDraftLocal(key, JSON.stringify({ text: live.text, baseSavedAt: live.base, sent: live.sent } satisfies Local)) }
  const settle = (stored: Saved) => {
    live.stored = stored.text; live.base = stored.savedAt; live.sent = []
    if (live.text === live.stored) { if (current()) clearDraftLocal(key); setState('saved') } else { keepLocal(); setState('unsaved') }
  }
  const setConflict = (next: Saved | null) => { live.conflict = next; showConflict(next) }

  async function save(): Promise<boolean> {
    if (!current()) return false
    const sent = live.text
    live.sent = [...live.sent.filter(text => text !== sent), sent]
    while (live.sent.join('').length > 1_000_000) live.sent.shift() // leaves room in sessionStorage for the words themselves
    keepLocal() // before sending, so a reload in the middle knows this text too
    setState('saving'); setError('')
    try {
      const answer = await send(sent, live.base)
      if (answer.saved) { settle({ text: sent, savedAt: answer.savedAt }); return true }
      if (!live.sent.includes(answer.text)) { setConflict({ text: answer.text, savedAt: answer.savedAt }); setState('unsaved'); return false }
      settle(answer)
      return answer.text === sent || await save()
    } catch (problem) {
      setError((problem as Error).message); setState('error')
      return false
    }
  }

  /** Saves now if anything is unsaved. False when the words are not stored. */
  async function flush(): Promise<boolean> {
    clearTimeout(live.timer)
    while (live.running) await live.running
    if (live.conflict) return false
    if (live.text === live.stored && !live.sent.length) { settle({ text: live.stored, savedAt: live.base }); return true }
    live.running = save().finally(() => { live.running = null })
    return live.running
  }

  function setText(next: string) {
    live.text = next; showText(next); setState('unsaved'); keepLocal()
    clearTimeout(live.timer)
    if (!live.conflict) live.timer = window.setTimeout(() => void flush(), PAUSE_MS)
  }

  function keepMine() {
    if (!live.conflict) return
    live.stored = live.conflict.text; live.base = live.conflict.savedAt; live.sent = []
    setConflict(null); keepLocal(); void flush()
  }
  function keepTheirs() {
    if (!live.conflict) return
    live.text = live.conflict.text; showText(live.text)
    settle(live.conflict); setConflict(null)
  }

  useEffect(() => {
    drafts.set(key, live)
    void flush() // words kept from a failed save or a reload
    const hidden = () => { if (document.visibilityState === 'hidden') void flush() }
    const online = () => void flush()
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('online', online)
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('online', online); leaving.set(key, flush()) }
  }, []) // pages are keyed by what they edit, so the key never changes here

  // The local copy ends with the tab, so ask before closing it on unsaved words.
  useEffect(() => {
    if (state === 'saved') return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])

  return { text, setText, state, error, conflict, keepMine, keepTheirs, flush }
}
