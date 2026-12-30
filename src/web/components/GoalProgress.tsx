import { useId } from 'react'
import { api } from '../lib/api'

export type Goal = { id: string; targetWords: number; window: 'day' | 'week' | 'month'; wordsDone: number }

export const loadGoals = () => api<Goal[]>(`/goals?timezone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`)

export default function GoalProgress({ goal }: { goal: Goal }) {
  const id = useId()
  const period = { day: 'today', week: 'this week', month: 'this month' }[goal.window]
  return <div className="rd-goal-progress">
    <span id={id}>{goal.wordsDone >= goal.targetWords && 'Goal met. '}{goal.wordsDone.toLocaleString()} of {goal.targetWords.toLocaleString()} words {period}</span>
    <progress aria-labelledby={id} max={goal.targetWords} value={Math.min(goal.wordsDone, goal.targetWords)} />
  </div>
}
