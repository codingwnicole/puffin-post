import { expect, it } from 'vitest'
import { easeBack, waitingDays } from '../../src/web/lib/away'

const away = { since: '2026-12-10T00:00:00Z', until: '2026-12-20T00:00:00Z' }
const at = Date.parse

it('leaves the days away out of the wait', () => {
  expect(waitingDays('2026-12-08T00:00:00Z', away, at('2026-12-15T00:00:00Z'))).toBe(2)
  expect(waitingDays('2026-12-08T00:00:00Z', away, at('2026-12-23T00:00:00Z'))).toBe(5)
  expect(waitingDays('2026-12-15T00:00:00Z', away, at('2026-12-23T00:00:00Z'))).toBe(3)
  expect(waitingDays('2026-12-21T00:00:00Z', away, at('2026-12-23T00:00:00Z'))).toBe(2)
  expect(waitingDays('2026-12-08T00:00:00Z', null, at('2026-12-15T00:00:00Z'))).toBe(7)
  expect(waitingDays(null, away)).toBeNull()
})

it('brings owed threads back three a day, longest waiting first', () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: i, lastActivityAt: `2026-12-${String(10 - i).padStart(2, '0')}T00:00:00Z`, createdAt: '2026-11-01T00:00:00Z' }))
  const first = easeBack(ten, away, at('2026-12-20T09:00:00Z'))
  expect(first).toMatchObject({ held: 7 })
  expect(first.shown.map(row => row.id)).toEqual([9, 8, 7])
  expect(easeBack(ten, away, at('2026-12-21T09:00:00Z')).held).toBe(4)
  expect(easeBack(ten, away, at('2026-12-27T00:00:00Z')).held).toBe(0)
  expect(easeBack(ten, away, at('2026-12-15T00:00:00Z')).held).toBe(0) // still away: everything stays listed
  expect(easeBack(ten, null).held).toBe(0)
  // paused by mistake and ended within the hour: nothing to ease back from
  expect(easeBack(ten, { since: '2026-12-20T00:00:00Z', until: '2026-12-20T00:59:00Z' }, at('2026-12-20T09:00:00Z')).held).toBe(0)
})
