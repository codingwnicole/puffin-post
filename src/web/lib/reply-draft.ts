import { useEffect, useRef, useState } from 'react'
import { api, clearDraftLocal, restoreDraftJson, saveDraftLocal } from './api'

type Saved = { text: string; savedAt: string | null }
type Local = { text: string; baseSavedAt: string | null }

const PAUSE_MS = 1500
export const MAX_REPLY = 100_000

/** The last save started by a page being left. Read a draft only after it, or the page would open on the older text. */
export let leaving: Promise<unknown> = Promise.resolve()

/** One thread's reply text: saves itself after a pause, one request at a time, and never replaces what was typed. */
export function useReplyDraft(branchId: string, initial: { text: string; savedAt: string } | null) {
  const key = `reply:${branchId}`
  const [start] = useState(() => {
    const server: Saved = initial ?? { text: '', savedAt: null }, local = restoreDraftJson<Local>(key)
    if (!local || local.text === server.text) return { server, text: server.text, base: server.savedAt, conflict: null }
    return { server, text: local.text, base: local.baseSavedAt, conflict: local.baseSavedAt === server.savedAt ? null : server }
  })
  const [text, showText] = useState(start.text)
  const [state, setState] = useState<'saved' | 'unsaved' | 'saving' | 'error'>(start.text === start.server.text ? 'saved' : 'unsaved')
  const [error, setError] = useState('')
  const [conflict, showConflict] = useState<Saved | null>(start.conflict)
  // The live values: a save that ends late must see the words typed since, not those of its own render.
  const live = useRef({
    text: start.text, stored: start.server.text, base: start.base, conflict: start.conflict,
    failed: null as string | null, // sent, but no answer came: the server may still have stored it
    running: null as Promise<boolean> | null, timer: 0,
  }).current

  const keepLocal = () => saveDraftLocal(key, JSON.stringify({ text: live.text, baseSavedAt: live.base } satisfies Local))
  const settle = (stored: Saved) => {
    live.stored = stored.text; live.base = stored.savedAt; live.failed = null
    if (live.text === live.stored) { clearDraftLocal(key); setState('saved') } else { keepLocal(); setState('unsaved') }
  }
  const setConflict = (next: Saved | null) => { live.conflict = next; showConflict(next) }

  async function save(): Promise<boolean> {
    const sent = live.text
    setState('saving'); setError('')
    try {
      const answer = await api<{ saved: true; savedAt: string | null } | { saved: false } & Saved>(`/branches/${branchId}/draft`, 'PUT', { text: sent, baseSavedAt: live.base })
      if (answer.saved) { settle({ text: sent, savedAt: answer.savedAt }); return true }
      const ours = answer.text === sent || answer.text === live.failed
      if (!ours) { setConflict({ text: answer.text, savedAt: answer.savedAt }); setState('unsaved'); return false }
      settle(answer)
      return answer.text === sent || await save()
    } catch (problem) {
      live.failed = sent
      setError(sent.length > MAX_REPLY ? `A reply can be up to ${MAX_REPLY.toLocaleString()} characters.` : (problem as Error).message); setState('error')
      return false
    }
  }

  /** Saves now if anything is unsaved. False when the words are not stored. */
  async function flush(): Promise<boolean> {
    clearTimeout(live.timer)
    while (live.running) await live.running
    if (live.conflict) return false
    if (live.text === live.stored && live.failed === null) { settle({ text: live.stored, savedAt: live.base }); return true }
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
    live.stored = live.conflict.text; live.base = live.conflict.savedAt; live.failed = null
    setConflict(null); keepLocal(); void flush()
  }
  function keepTheirs() {
    if (!live.conflict) return
    live.text = live.conflict.text; showText(live.text)
    settle(live.conflict); setConflict(null)
  }

  useEffect(() => {
    void flush() // words kept from a failed save or a reload
    const hidden = () => { if (document.visibilityState === 'hidden') void flush() }
    document.addEventListener('visibilitychange', hidden)
    return () => { document.removeEventListener('visibilitychange', hidden); leaving = flush() }
  }, []) // the page is keyed by thread, so branchId never changes here

  // The local copy ends with the tab, so ask before closing it on unsaved words.
  useEffect(() => {
    if (state === 'saved') return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])

  return { text, setText, state, error, conflict, keepMine, keepTheirs, flush }
}
