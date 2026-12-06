import { describe, expect, it } from 'vitest'
import { calendarDaysAfter, isSprintStats, sprintStatsBoundaries } from '../../src/shared/sprint-stats'

describe('persisted sprint statistics', () => {
  it('uses local calendar boundaries across daylight-saving changes', () => {
    const bounds = sprintStatsBoundaries(new Date('2026-03-09T15:00:00.000Z'), 'America/Chicago')
    expect(bounds.todayStart).toBe('2026-03-09T05:00:00.000Z')
    expect(bounds.weekStart).toBe('2026-03-09T05:00:00.000Z')
  })

  it('adds activity intervals as calendar days in the chosen time zone', () => {
    // 02:30 is skipped by the spring-forward transition in Chicago; the due
    // time moves to the next representable wall time, 03:30 local.
    expect(calendarDaysAfter('2026-03-07T08:30:00.000Z', 1, 'America/Chicago')).toBe('2026-03-08T08:30:00.000Z')
  })

  it('accepts valid totals and rejects incomplete or legacy mock responses', () => {
    const aggregate = { words: 0, replies: 0, sessions: 0 }
    expect(isSprintStats({ timezone: 'UTC', today: aggregate, thisWeek: aggregate, allTime: aggregate, mostRecent: null })).toBe(true)
    expect(isSprintStats([])).toBe(false)
    expect(isSprintStats({ timezone: 'UTC', today: {}, thisWeek: aggregate, allTime: aggregate, mostRecent: null })).toBe(false)
  })
})
