import { useEffect, useRef } from 'react'
import type { InboxBranch } from '../../db/repositories/branches'
import { api } from './api'

/** Reads the shown threads' missing or old previews from Tumblr, 20 at a time. Best effort: a card without one still works. */
export function usePreviews(branches: InboxBranch[], apply: (update: (branch: InboxBranch) => InboxBranch) => void) {
  const asked = useRef(new Set<string>()), active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    const ids = branches.filter(branch => branch.previewDue && !asked.current.has(branch.id)).map(branch => branch.id)
    ids.forEach(id => asked.current.add(id))
    void (async () => {
      for (let at = 0; at < ids.length && active.current; at += 20) {
        const { previews } = await api<{ previews: Record<string, string | null> }>('/branches/previews', 'POST', { ids: ids.slice(at, at + 20) })
        if (!active.current || !previews) return
        apply(branch => branch.id in previews ? { ...branch, latestReplyExcerpt: previews[branch.id], previewDue: 0 } : branch)
        Object.keys(previews).forEach(id => asked.current.delete(id))
      }
    })().catch(() => { /* Tumblr or our limit said no: the next visit tries again. */ })
  }, [branches]) // `apply` only wraps a state setter, so any render's copy will do.
}
