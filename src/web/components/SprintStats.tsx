import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { isSprintStats, type SprintStats as Stats } from '../../shared/sprint-stats'

export const SPRINT_HISTORY_SAVED = 'rptb:sprint-history-saved'

export default function SprintStats({ compact = false, onHistoryClick }: { compact?: boolean; onHistoryClick?: () => void }) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [hasOpened, setHasOpened] = useState(false)

  useEffect(() => {
    if (!hasOpened) return
    let latestRequest = 0
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const refresh = async () => {
      const request = ++latestRequest
      try {
        const value = await api<Stats>(`/sprints/stats?timezone=${encodeURIComponent(timezone)}`)
        if (!isSprintStats(value)) throw new Error('The server returned incomplete sprint totals.')
        if (request !== latestRequest) return
        setStats(value)
        setError('')
      } catch (problem) {
        if (request === latestRequest) setError((problem as Error).message || 'Saved sprint totals could not be loaded.')
      } finally {
        if (request === latestRequest) setLoading(false)
      }
    }
    window.addEventListener(SPRINT_HISTORY_SAVED, refresh)
    void refresh()
    return () => {
      latestRequest += 1
      window.removeEventListener(SPRINT_HISTORY_SAVED, refresh)
    }
  }, [hasOpened])

  return <section className={`tracking-card sprint-stats-widget${compact ? ' is-compact' : ''}`} aria-label="Writing statistics">
    <details onToggle={event => { if (event.currentTarget.open) setHasOpened(true) }}>
      <summary>Writing statistics <span className="field-help">Timed writing words</span></summary>
      {loading && <p className="field-help" role="status">Loading saved totals.</p>}
      {error && <p className="field-help" role="status">{stats ? 'Could not refresh. Showing the last loaded sprint totals.' : 'Saved sprint totals are unavailable right now.'} {error}</p>}
      {stats && <>
            <div className="sprint-stats-grid">
              <div><strong>{stats.today.words.toLocaleString()}</strong><span>Today</span></div>
              <div><strong>{stats.thisWeek.words.toLocaleString()}</strong><span>This week</span></div>
              <div><strong>{stats.allTime.words.toLocaleString()}</strong><span>All time</span></div>
            </div>
            <p className="field-help">{stats.today.replies.toLocaleString()} replies today · {stats.thisWeek.replies.toLocaleString()} this week</p>
            <p className="field-help">{stats.mostRecent
              ? `Last sprint: ${stats.mostRecent.words.toLocaleString()} words · ${stats.mostRecent.replies.toLocaleString()} replies`
              : 'Finish a sprint to start your writing history.'}</p>
          </>}
      <a className="text-button" href="#tools/sprints" onClick={onHistoryClick}>View timed writing history</a>
    </details>
  </section>
}
