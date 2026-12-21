import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'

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

  useEffect(() => { void load(); return () => { activeRef.current = false } }, [load])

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
      await api('/goals', 'POST', { targetWords, window, startsAt, endsAt })
      setAdding(false); form.reset(); void load()
    } catch (problem) { setError((problem as Error).message || 'Could not save the goal.') } finally { setSaving(false) }
  }

  const removeGoal = async (id: string) => {
    if (!window.confirm(`Delete this writing goal? Its progress stays in your sprint history.`)) return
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
        <p className="page-description">Set a word goal for a rolling window. Saved timed writing sessions count toward it, and the desk rail shows your progress while you write.</p>
      </div>
      {error && <p role="alert">{error}</p>}
      {!loading && goals.length === 0 && <div className="empty-state"><h3>No writing goals yet</h3><p>Add one to track words across your saved sessions.</p><button type="button" className="secondary-button" onClick={beginAdd}>Add a goal</button></div>}
      {!loading && goals.length > 0 && (
        <div className="goal-list">
          {goals.map(goal => (
            <article key={goal.id} className="goal-card tracking-card">
              <header className="goal-header">
                <div>
                  <strong>{goal.targetWords.toLocaleString()} words</strong>
                  <span className="goal-window">{windowLabel(goal.window)} goal</span>
                </div>
                <button type="button" className="text-button" onClick={() => removeGoal(goal.id)}>Delete</button>
              </header>
              <p className="goal-window-dates">{formatDate(goal.startsAt)} &ndash; {formatDate(goal.endsAt)}</p>
            </article>
          ))}
        </div>
      )}
      {adding && (
        <form className="goal-form tracking-card" onSubmit={submit}>
          <label>Target words<input name="targetWords" type="number" min="1" max="1000000" required placeholder="e.g. 1000" /></label>
          <label>
            Window
            <select name="window" required>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          <label>Starts<input name="startsAt" type="date" required /></label>
          <label>Ends<input name="endsAt" type="date" required /></label>
          <div className="goal-form-actions">
            <button type="button" className="secondary-button" disabled={saving} onClick={cancelAdd}>{saving ? 'Saving…' : 'Cancel'}</button>
            <button type="submit" className="button" disabled={saving}>{saving ? 'Saving…' : 'Add goal'}</button>
          </div>
        </form>
      )}
    </section>
  )
}
