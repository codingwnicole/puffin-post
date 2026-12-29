import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { confirmAction } from '../lib/confirm'

// <input type=date> gives YYYY-MM-DD; the API wants full ISO times. Start at local midnight, end at the last second of the end day.
const localDay = (offsetDays = 0) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

type Goal = {
  id: string; targetWords: number; window: 'day' | 'week' | 'month'; startsAt: string; endsAt: string
  active: boolean; createdAt: string; updatedAt: string
}

export default function WritingGoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const activeRef = useRef(true)

  const load = useCallback(async () => {
    setError('')
    try {
      const value = await api<Goal[]>('/goals')
      if (!activeRef.current) return
      setGoals(value)
    } catch (problem) {
      if (activeRef.current) setError((problem as Error).message || 'Could not load your writing goals.')
    } finally {
      if (activeRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => { activeRef.current = true; void load(); return () => { activeRef.current = false } }, [load])

  const formatDate = (value: string) => {
    try { return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) } catch { return value }
  }
  const windowLabel = (window: string) => ({ day: 'Daily', week: 'Weekly', month: 'Monthly' }[window] ?? window)

  const beginAdd = () => { setError(''); setAdding(true) }
  const cancelAdd = () => { setAdding(false) }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const targetWords = Number(new FormData(form).get('targetWords'))
    const window = new FormData(form).get('window') as 'day' | 'week' | 'month'
    const startsAt = String(new FormData(form).get('startsAt') ?? '')
    const endsAt = String(new FormData(form).get('endsAt') ?? '')
    if (!targetWords || !window || !startsAt || !endsAt) { setError('Fill in every field.'); return }
    setSaving(true); setError('')
    try {
      await api('/goals', 'POST', { targetWords, window, startsAt: new Date(`${startsAt}T00:00:00`).toISOString(), endsAt: new Date(`${endsAt}T23:59:59`).toISOString() })
      setAdding(false); form.reset(); void load()
    } catch (problem) { setError((problem as Error).message || 'Could not save the goal.') } finally { setSaving(false) }
  }

  const removeGoal = async ({ id, window, targetWords }: Goal) => {
    if (!await confirmAction(`Delete your ${windowLabel(window).toLowerCase()} goal of ${targetWords.toLocaleString()} words? Your timed writing history stays.`, 'Delete goal')) return
    setDeletingId(id); setError('')
    try {
      await api(`/goals/${id}`, 'DELETE')
      setGoals(goals.filter(g => g.id !== id))
    } catch (problem) { setError((problem as Error).message || 'Could not delete the goal.') } finally { setDeletingId(null) }
  }

  return (
    <section className="rd-goals" aria-labelledby="goals-title">
      <div className="goals-page-heading">
        <h1 id="goals-title" className="page-heading">Writing goals</h1>
        <p className="page-description">Set a word goal for a day, week or month. You can have one goal per window; a new one replaces the old.</p>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Loading writing goals…</p>}
      {!loading && !error && goals.length === 0 && !adding && <div className="empty-state"><h3>No writing goals yet</h3><p>Add one to track words across your saved sessions.</p><button type="button" className="secondary-button" onClick={beginAdd}>Add a goal</button></div>}
      {!loading && goals.length > 0 && (
        <div className="goal-list">
          {goals.map(goal => (
            <article key={goal.id} className="goal-card tracking-card">
              <header className="goal-header">
                <div>
                  <strong>{goal.targetWords.toLocaleString()} words</strong>
                  <span className="goal-window">{windowLabel(goal.window)} goal</span>
                </div>
                <button type="button" className="text-button" onClick={() => removeGoal(goal)}>Delete</button>
              </header>
              <p className="goal-window-dates">{formatDate(goal.startsAt)} &ndash; {formatDate(goal.endsAt)}</p>
            </article>
          ))}
        </div>
      )}
      {adding && (
        <form className="goal-form tracking-card tracking-form" onSubmit={submit}>
          <label>Target words<input name="targetWords" type="number" min="1" max="1000000" required placeholder="1000" /></label>
          <label>
            Window
            <select name="window" required>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          <label>Starts<input name="startsAt" type="date" required defaultValue={localDay()} /></label>
          <label>Ends<input name="endsAt" type="date" required defaultValue={localDay(6)} /></label>
          <div className="goal-form-actions">
            <button type="button" className="secondary-button" disabled={saving} onClick={cancelAdd}>Cancel</button>
            <button type="submit" className="button" disabled={saving}>{saving ? 'Saving…' : 'Add goal'}</button>
          </div>
        </form>
      )}
    </section>
  )
}
