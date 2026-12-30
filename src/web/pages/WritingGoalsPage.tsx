import { useCallback, useEffect, useRef, useState } from 'react'
import GoalProgress, { loadGoals, type Goal } from '../components/GoalProgress'
import { api } from '../lib/api'
import { confirmAction } from '../lib/confirm'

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
      const value = await loadGoals()
      if (!activeRef.current) return
      setGoals(value)
    } catch (problem) {
      if (activeRef.current) setError((problem as Error).message || 'Could not load your writing goals.')
    } finally {
      if (activeRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => { activeRef.current = true; void load(); return () => { activeRef.current = false } }, [load])

  const windowLabel = (window: string) => ({ day: 'Daily', week: 'Weekly', month: 'Monthly' }[window] ?? window)

  const beginAdd = () => { setError(''); setAdding(true) }
  const cancelAdd = () => { setAdding(false) }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const targetWords = Number(new FormData(form).get('targetWords'))
    const window = new FormData(form).get('window') as 'day' | 'week' | 'month'
    if (!targetWords || !window) { setError('Fill in every field.'); return }
    setSaving(true); setError('')
    try {
      await api('/goals', 'POST', { targetWords, window })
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
        <p className="page-description">Set a word goal for a day, week or month. It fills from timed writing, and from replies you mark "I replied" on the writing page, and starts again each period. A new goal replaces the old one for the same period.</p>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Loading writing goals…</p>}
      {!loading && !error && goals.length === 0 && !adding && <div className="empty-state"><h3>No writing goals yet</h3><p>Add one to see your words add up.</p><button type="button" className="secondary-button" onClick={beginAdd}>Add a goal</button></div>}
      {!loading && goals.length > 0 && (
        <div className="goal-list">
          {goals.map(goal => (
            <article key={goal.id} className="goal-card tracking-card">
              <header className="goal-header">
                <strong>{windowLabel(goal.window)} goal</strong>
                <button type="button" className="text-button" disabled={deletingId === goal.id} onClick={() => removeGoal(goal)}>Delete</button>
              </header>
              <GoalProgress goal={goal} />
            </article>
          ))}
        </div>
      )}
      {!loading && goals.length > 0 && !adding && <button type="button" className="secondary-button" onClick={beginAdd}>Add a goal</button>}
      {adding && (
        <form className="goal-form tracking-card tracking-form" onSubmit={submit}>
          <label>Words<input name="targetWords" type="number" min="1" max="1000000" required /></label>
          <label>
            How often
            <select name="window" required>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          <div className="goal-form-actions">
            <button type="button" className="secondary-button" disabled={saving} onClick={cancelAdd}>Cancel</button>
            <button type="submit" className="button" disabled={saving}>{saving ? 'Saving…' : 'Add goal'}</button>
          </div>
        </form>
      )}
    </section>
  )
}
