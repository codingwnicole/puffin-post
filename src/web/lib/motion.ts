import { useEffect, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

// The Settings motion choice (data-motion on <html>, lib/theme.ts) on top of the OS setting, which always wins.
// 'gentle' keeps small transitions but drops cascades, tilt, the wheel spin and scene glides; 'off' drops everything.
export function motionLevel(): 'full' | 'gentle' | 'off' {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off'
  const chosen = document.documentElement.dataset.motion
  return chosen === 'off' || chosen === 'gentle' ? chosen : 'full'
}

// Entrance animations (CSS `rise` with --i stagger) should play once, when the list first
// appears, not again every time a reload re-renders it. Pass `ready` = "the list is on screen"
// and put `data-entered={entered ? '' : undefined}` on its container; styles.css turns the child
// animations off once the attribute is set.
export function useEntered(ready = true, delay = 700) {
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    if (!ready || entered) return
    const timer = window.setTimeout(() => setEntered(true), delay)
    return () => window.clearTimeout(timer)
  }, [ready, entered, delay])
  return entered
}

// Scene moves: when a scene's turn changes it leaves one section and lands in another (Replies you owe now <-> the RP groups).
// While a move runs, every scene card carries a view-transition name so the browser glides the moved card to its new
// place and the others close the gap. Same View Transitions API as page swaps in App.tsx; no animation library.
// The update must commit its DOM change before its promise resolves (InboxPage's reload uses flushSync), or the
// browser snapshots the old list and the change simply appears without the glide.
let sceneMoving = false
const sceneListeners = new Set<() => void>()
function setSceneMoving(value: boolean) { sceneMoving = value; sceneListeners.forEach(listener => listener()) }
export function useSceneMoving() {
  return useSyncExternalStore(listener => { sceneListeners.add(listener); return () => { sceneListeners.delete(listener) } }, () => sceneMoving)
}
export async function runSceneMove(update: () => Promise<void>) {
  if (!document.startViewTransition || motionLevel() !== 'full') { await update(); return }
  flushSync(() => setSceneMoving(true)) // the old snapshot must already carry the names
  document.documentElement.dataset.vt = 'scene'
  const transition = document.startViewTransition(update)
  transition.ready.catch(() => undefined)
  try { await transition.updateCallbackDone; await transition.finished.catch(() => undefined) }
  finally { delete document.documentElement.dataset.vt; setSceneMoving(false) }
}

// Pointer tilt for cards you owe: 0..1 across and down the card, read by redesign.css on the card's paper layer only.
// Set straight on the element (a per-frame pointer effect, AGENTS.md rule 6) so moving the mouse never re-renders React.
export const cardTilt = {
  onPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || motionLevel() !== 'full') return
    const box = event.currentTarget.getBoundingClientRect(), clamp = (value: number) => Math.min(1, Math.max(0, value)).toFixed(3)
    event.currentTarget.style.setProperty('--px', clamp((event.clientX - box.left) / box.width))
    event.currentTarget.style.setProperty('--py', clamp((event.clientY - box.top) / box.height))
  },
  onPointerLeave(event: React.PointerEvent<HTMLElement>) { event.currentTarget.style.removeProperty('--px'); event.currentTarget.style.removeProperty('--py') },
}
