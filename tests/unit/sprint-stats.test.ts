import { describe, expect, it } from 'vitest'
import { calendarDaysAfter, goalPeriod, isSprintStats, sprintStatsBoundaries } from '../../src/shared/sprint-stats'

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

  it('finds the goal period in the writer\'s own day, week and month', () => {
    expect(goalPeriod('day', new Date('2026-12-29T04:30:00Z'), 'America/New_York').start.toISOString()).toBe('2026-12-28T05:00:00.000Z')
    expect(goalPeriod('month', new Date('2026-12-29T12:00:00Z'), 'UTC').end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    const spring = goalPeriod('day', new Date('2026-03-08T16:00:00Z'), 'America/New_York')
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 3_600_000)
    expect(goalPeriod('day', new Date('2026-12-28T16:00:00Z'), 'Asia/Tokyo').start.toISOString()).toBe('2026-12-28T15:00:00.000Z')
    // Santiago skips midnight on 6 September 2026: that day starts at 01:00.
    expect(goalPeriod('day', new Date('2026-09-06T12:00:00Z'), 'America/Santiago').start.toISOString()).toBe('2026-09-06T04:00:00.000Z')
    const week = goalPeriod('week', new Date('2027-01-03T12:00:00Z'), 'UTC')
    expect([week.start.toISOString(), week.end.toISOString()]).toEqual(['2026-12-28T00:00:00.000Z', '2027-01-04T00:00:00.000Z'])
  })
})
