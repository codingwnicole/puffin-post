import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runRefreshBatch } from '../../src/refresh/runner'
import { sendDuePushes, sendWorkspacePush } from '../../src/routes/push'
import { starterInput, trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { vi.unstubAllGlobals(); await fixture?.dispose() })

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
const json = async (path: string, tenant = 'a') => await (await fixture.request(path, 'GET', undefined, tenant)).json() as any
const goAway = (until = days(10), timezone = 'America/Chicago') => fixture.request('/api/away', 'PUT', { until, timezone })
const comeHome = () => fixture.env.DB.prepare('UPDATE notification_preferences SET away_until=?').bind(days(-1)).run()

async function owedThread() {
  const starter = await (await fixture.request('/api/starters', 'POST', starterInput)).json() as { id: string }
  const branch = await (await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a', status: 'your_turn' })).json() as { id: string }
  await fixture.env.DB.batch([
    fixture.env.DB.prepare('UPDATE reply_branches SET next_check_at=? WHERE id=?').bind(days(-1), branch.id),
    fixture.env.DB.prepare("INSERT INTO reply_drafts (id,workspace_id,title,state,reminder_at,created_at,updated_at) VALUES ('d','a','Note','open',?1,?1,?1)").bind(days(-1)),
    fixture.env.DB.prepare("INSERT INTO user_activity_notifications (workspace_id,user_id,notification_key,created_at) VALUES ('a','a','ask:1',?)").bind(days(-1)),
  ])
  return { starter, branch }
}

it('reads zero while away and the real counts after', async () => {
  await owedThread()
  const counts = async () => { const inbox = await json('/api/inbox'); return { inbox, numbers: [inbox.yourTurnCount, inbox.overdueDraftCount, inbox.dueSoonCount, (await json('/api/tumblr-activity/unread-count')).count] } }
  const before = await counts()
  expect(before.numbers.every(n => n > 0)).toBe(true)
  expect(before.inbox.away).toBeNull()
  expect(await json('/api/away')).toBeNull()
  expect((await goAway()).status).toBe(200)
  const during = await counts()
  expect(during.numbers).toEqual([0, 0, 0, 0])
  expect(during.inbox.branches).toHaveLength(before.inbox.branches.length)
  expect(during.inbox.branches[0]).toMatchObject({ awaySince: during.inbox.away.since, awayUntil: during.inbox.away.until })
  expect((await fixture.request('/api/away', 'DELETE')).status).toBe(204)
  const after = await counts()
  expect(after.numbers).toEqual(before.numbers)
  expect(Date.parse(after.inbox.away.until)).toBeLessThanOrEqual(Date.now()) // kept, for the easy way back
  expect(await json('/api/away')).toEqual(after.inbox.away)
  expect(await json('/api/away', 'b')).toBeNull()
})

async function pushSetup() {
  await owedThread()
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const env = { ...fixture.env, PUSH_VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)) }
  await fixture.env.DB.prepare("INSERT INTO push_subscriptions (id,workspace_id,user_id,endpoint) VALUES ('s','a','a','https://fcm.googleapis.com/a')").run()
  const fetcher = vi.fn().mockImplementation(async () => new Response('', { status: 201 }))
  return { env, fetcher }
}

it('sends no push while away', async () => {
  const { env, fetcher } = await pushSetup()
  await goAway()
  vi.stubGlobal('fetch', fetcher)
  expect(await sendWorkspacePush(env, 'a')).toBe(false)
  await sendDuePushes(env)
  expect(fetcher).not.toHaveBeenCalled()
})

it('pushes again once the date passes', async () => {
  const { env, fetcher } = await pushSetup()
  await goAway()
  await comeHome()
  vi.stubGlobal('fetch', fetcher)
  expect(await sendWorkspacePush(env, 'a')).toBe(true)
  await sendDuePushes(env)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('still sends to another member of the workspace', async () => {
  const { env, fetcher } = await pushSetup()
  await goAway()
  await fixture.env.DB.batch([
    fixture.env.DB.prepare("INSERT INTO users (id,email,display_name,auth_identity) VALUES ('c','c@example.com','c','c')"),
    fixture.env.DB.prepare("INSERT INTO memberships (workspace_id,user_id,role) VALUES ('a','c','member')"),
    fixture.env.DB.prepare("INSERT INTO push_subscriptions (id,workspace_id,user_id,endpoint) VALUES ('s2','a','c','https://fcm.googleapis.com/c')"),
  ])
  vi.stubGlobal('fetch', fetcher)
  expect(await sendWorkspacePush(env, 'a')).toBe(true)
  await sendDuePushes(env)
  expect(fetcher.mock.calls.map(call => call[0])).toEqual(['https://fcm.googleapis.com/c', 'https://fcm.googleapis.com/c'])
})

it("a first-time save keeps the writer's time zone", async () => {
  await goAway(days(10), 'America/Chicago')
  expect((await json('/api/notifications/preferences')).timezone).toBe('America/Chicago')
  await goAway(days(12), 'Europe/Paris') // later saves leave the chosen zone alone
  expect((await json('/api/notifications/preferences')).timezone).toBe('America/Chicago')
})

it('saving notification settings does not end the trip', async () => {
  await goAway()
  const before = await json('/api/away')
  expect((await fixture.request('/api/notifications/preferences', 'PUT', {
    inAppEnabled: true, pushEnabled: false, globalMuted: false, notifyReplies: true, notifyReminders: true,
    notifyPossibleThreads: true, notifyActivityRequirements: true, timezone: 'UTC', quietStartLocal: null, quietEndLocal: null,
  })).status).toBe(200)
  expect(await json('/api/away')).toEqual(before)
})

it('changing the date keeps the original start', async () => {
  await goAway()
  await fixture.env.DB.prepare('UPDATE notification_preferences SET away_since=?').bind(days(-3)).run()
  const start = (await json('/api/away')).since
  const until = days(20)
  await goAway(until)
  expect(await json('/api/away')).toEqual({ since: start, until })
  await comeHome()
  await goAway()
  expect((await json('/api/away')).since).not.toBe(start) // a new trip starts now
})

it('refuses a past date and more than a year', async () => {
  expect((await goAway(days(-1))).status).toBe(400)
  expect((await goAway(days(400))).status).toBe(400)
  expect((await goAway(days(10), 'Not/AZone')).status).toBe(400)
  expect(await json('/api/away')).toBeNull()
})

it('keeps syncing threads while away', async () => {
  await fixture.env.DB.prepare("UPDATE partners SET blog_identifier='friend.tumblr.com' WHERE id='partner-a'").run()
  const { starter, branch } = await owedThread()
  await goAway()
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ response: { notes: [{ type: 'reblog', blog_name: 'friend', post_id: 'reply-1', reblog_parent_blog_name: 'a', timestamp: 100 }] } }), { status: 200, headers: { 'content-type': 'application/json' } }))
  await runRefreshBatch(fixture.env, new Date(), 10)
  const { branches } = await json(`/api/starters/${starter.id}`)
  expect(branches.find((row: any) => row.id === branch.id)).toMatchObject({ latestPostId: 'reply-1', refreshError: null })
})

it('nudges for reminders the writer set, never just for owing a reply', async () => {
  const { env, fetcher } = await pushSetup()
  await fixture.env.DB.batch([fixture.env.DB.prepare('UPDATE reply_branches SET next_check_at=NULL'), fixture.env.DB.prepare('DELETE FROM reply_drafts')])
  vi.stubGlobal('fetch', fetcher)
  await sendDuePushes(env)
  expect(fetcher).not.toHaveBeenCalled()
  await fixture.env.DB.batch([
    fixture.env.DB.prepare('UPDATE reply_branches SET next_check_at=?').bind(days(-1)),
    fixture.env.DB.prepare("UPDATE characters SET state='archived' WHERE id='character-a'"),
  ])
  await sendDuePushes(env)
  expect(fetcher).not.toHaveBeenCalled()
  await fixture.env.DB.prepare("UPDATE characters SET state='active' WHERE id='character-a'").run()
  await sendDuePushes(env)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('does not let devices it skips use up the batch', async () => {
  const { env, fetcher } = await pushSetup()
  await fixture.env.DB.batch(Array.from({ length: 9 }, (_, i) =>
    fixture.env.DB.prepare("INSERT INTO push_subscriptions (id,workspace_id,user_id,endpoint) VALUES (?,'a','a',?)").bind(`0${i}`, `https://blocked.example.com/${i}`)))
  vi.stubGlobal('fetch', fetcher)
  await sendDuePushes(env)
  expect(fetcher.mock.calls.map(call => call[0])).toEqual(['https://fcm.googleapis.com/a'])
})
