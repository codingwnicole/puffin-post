import { useEffect, useRef } from 'react'
import { useNativeDialog } from '../lib/dialog'
import { usePendingConfirm } from '../lib/confirm'

// Single confirm dialog rendered once in AppShell; pages call confirmAction() from lib/confirm.ts.
export default function ConfirmHost() {
  const pending = usePendingConfirm()
  const ref = useRef<HTMLDialogElement>(null)
  useNativeDialog(ref, Boolean(pending))
  // The page that asked is gone after a navigation, so its question is too.
  useEffect(() => { if (!pending) return; const cancel = () => pending.answer(false); window.addEventListener('hashchange', cancel); return () => window.removeEventListener('hashchange', cancel) }, [pending])
  if (!pending) return null
  return <dialog ref={ref} className="modal-overlay rd-dialog" aria-labelledby="confirm-dialog-title" onCancel={event => { event.preventDefault(); pending.answer(false) }}>
    <div className="modal-card rd-dialog-card">
      <h3 id="confirm-dialog-title">{pending.message}</h3>
      <div className="modal-actions">
        <button type="button" className="danger-button" onClick={() => pending.answer(true)}>{pending.confirmLabel}</button>
        <button type="button" className="secondary-button" autoFocus onClick={() => pending.answer(false)}>Cancel</button>
      </div>
    </div>
  </dialog>
}
