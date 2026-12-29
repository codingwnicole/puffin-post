import { useSyncExternalStore } from 'react'

// In-app replacement for window.confirm: some in-app browsers (and automated testers) silently answer
// false to window.confirm, so a delete button looked dead. Same store shape as lib/toast.ts; ConfirmHost renders it.
export interface PendingConfirm { message: string; confirmLabel: string; answer: (ok: boolean) => void }

let current: PendingConfirm | null = null
const listeners = new Set<() => void>()
const emit = () => { for (const listener of listeners) listener() }

// Name the thing in the message and the action on the button ("Delete thread"), so the button makes sense on its own.
export function confirmAction(message: string, confirmLabel: string): Promise<boolean> {
  current?.answer(false)
  return new Promise(resolve => {
    current = { message, confirmLabel, answer: ok => { current = null; emit(); resolve(ok) } }
    emit()
  })
}

export function usePendingConfirm(): PendingConfirm | null {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => current)
}
