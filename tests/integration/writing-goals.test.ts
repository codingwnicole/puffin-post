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

const goalsIn = async (tz = 'UTC', tenant = 'a') => {
  const response = await fixture.request(`/api/goals?timezone=${encodeURIComponent(tz)}`, 'GET', undefined, tenant)
  expect(response.status).toBe(200)
  return await response.json() as { wordsDone: number; periodEndsAt: string }[]
}
const done = async () => (await goalsIn())[0].wordsDone
const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
async function goal(tenant = 'a') {
  expect((await fixture.request('/api/goals', 'POST', { targetWords: 1000, window: 'week' }, tenant)).status).toBe(201)
}
async function sprint(words: number, endedAt = days(0)) {
  expect((await fixture.request('/api/sprints', 'POST', {
    id: crypto.randomUUID(), title: 'Sprint', kind: 'solo', startedAt: endedAt, endedAt,
    durationSeconds: 900, wordsCredited: words, repliesCompleted: 1, goalWords: null,
  })).status).toBe(201)
}
async function thread() {
  expect((await fixture.request('/api/starters', 'POST', { characterId: 'character-a', title: 'Lamp', description: 'The lamp is out.' })).status).toBe(201)
  const { branches } = await (await fixture.request('/api/inbox')).json() as { branches: { id: string; starterId: string }[] }
  let savedAt: string | null = null
  return {
    ...branches[0],
    async reply(text: string) {
      const put = await fixture.request(`/api/branches/${branches[0].id}/draft`, 'PUT', { text, baseSavedAt: savedAt })
      savedAt = (await put.json() as { savedAt: string | null }).savedAt
      expect((await fixture.request(`/api/branches/${branches[0].id}/replied`, 'POST')).status).toBe(200)
    },
  }
}

it('adds timed writing and replies, counts one draft once and the next draft separately', async () => {
  await goal()
  await sprint(200)
  const lamp = await thread()
  await lamp.reply('one two three')
  expect(await done()).toBe(203)
  await lamp.reply('one two three four five')
  expect(await done()).toBe(205)
  await lamp.reply('')
  expect(await done()).toBe(205)
  await lamp.reply('a new four words')
  expect(await done()).toBe(209)
  expect(Date.parse((await goalsIn())[0].periodEndsAt)).toBeGreaterThan(Date.now())
})

it('leaves out last period and other people', async () => {
  await goal()
  await goal('b')
  await sprint(50, days(40))
  await sprint(7)
  const db = fixture.env.DB
  const reply = (workspace: string, user: string, words: number, at: string) => db.prepare('INSERT INTO reply_words (workspace_id,user_id,reply_branch_id,draft_started_at,words,written_at) VALUES (?,?,?,?,?,?)')
    .bind(workspace, user, crypto.randomUUID(), at, words, at)
  await db.batch([reply('a', 'a', 60, days(40)), reply('a', 'b', 70, days(0)), reply('b', 'b', 3, days(0))])
  expect(await done()).toBe(7)
  expect((await goalsIn('UTC', 'b'))[0].wordsDone).toBe(3)
})

it('keeps the words when the thread is deleted, and drops them with the account', async () => {
  await goal()
  const lamp = await thread()
  await lamp.reply('one two three')
  expect((await fixture.request(`/api/starters/${lamp.starterId}`, 'DELETE')).status).toBeLessThan(300)
  expect(await done()).toBe(3)
  expect((await fixture.request('/api/settings/account', 'DELETE', { confirm: 'DELETE' })).status).toBe(204)
  expect(await fixture.env.DB.prepare('SELECT COUNT(*) AS n FROM reply_words').first()).toEqual({ n: 0 })
})

it('falls back to UTC for an unknown time zone', async () => {
  await goal()
  expect((await goalsIn('Not/AZone'))[0].periodEndsAt).toBe((await goalsIn('UTC'))[0].periodEndsAt)
})

const reply = () => fixture.env.DB.prepare('SELECT words, written_at AS at FROM reply_words ORDER BY written_at').all<{ words: number; at: string }>().then(r => r.results)
// The writer's turn again, with the last activity `ms` from now. The partner has answered if that is after the count.
const turnBack = (ms: number) => fixture.env.DB.prepare("UPDATE reply_branches SET status='your_turn', last_activity_at=?").bind(new Date(Date.now() + ms).toISOString()).run()
const longAgo = () => fixture.env.DB.prepare('UPDATE reply_words SET written_at=?').bind(days(40)).run()

it('counts a new reply typed over the old draft, but not a second go at the same one', async () => {
  await goal()
  const lamp = await thread()
  await lamp.reply('one two three')
  await turnBack(-60_000) // "I replied" undone
  await lamp.reply('one two three four')
  expect(await done()).toBe(4)
  await turnBack(60_000) // they answered
  await lamp.reply('five six')
  expect(await done()).toBe(6)
})

it('counts a new reply of the same length in a later period', async () => {
  await goal()
  const lamp = await thread()
  await lamp.reply('one two three')
  await longAgo()
  await turnBack(-86_400_000)
  await lamp.reply('six seven eight')
  expect(await done()).toBe(3)
  expect((await reply()).map(row => row.words)).toEqual([3, 3])
})

it('keeps a correction in the period the reply was first counted in', async () => {
  await goal()
  const lamp = await thread()
  await lamp.reply('one two three')
  await longAgo()
  const [first] = await reply()
  await lamp.reply('one two three four')
  expect(await reply()).toEqual([{ words: 4, at: first.at }])
  expect(await done()).toBe(0)
})
