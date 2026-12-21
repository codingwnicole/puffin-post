// /api/goals was written but never mounted, so the page showed a raw 404. A same-window goal replaces the old one.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })

it('lists, replaces and deletes writing goals', async () => {
  expect((await fixture.request('/api/goals')).status).toBe(200)
  const body = (targetWords: number) => ({ targetWords, window: 'week', startsAt: '2026-12-21T06:00:00.000Z', endsAt: '2026-12-28T05:59:59.000Z' })
  expect((await fixture.request('/api/goals', 'POST', body(1000))).status).toBe(201)
  const second = await fixture.request('/api/goals', 'POST', body(2000))
  expect(second.status).toBe(201)
  const goals = await (await fixture.request('/api/goals')).json() as { id: string; targetWords: number }[]
  expect(goals.map(goal => goal.targetWords)).toEqual([2000])
  expect((await fixture.request('/api/goals/' + goals[0].id, 'DELETE')).status).toBe(204)
  expect((await fixture.request('/api/goals', 'POST', body(500))).status).toBe(201)
})
