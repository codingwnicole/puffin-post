import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'
import { threadClient } from '../../src/summaries/runner'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let id: string

beforeEach(async () => {
  fixture = await trackingFixture()
  expect((await fixture.request('/api/starters', 'POST', { characterId: 'character-a', title: 'Lamp', description: 'The lamp is out.' })).status).toBe(201)
  id = (await inbox()).branches[0].id
}, 30_000)
afterEach(async () => { await fixture?.dispose() })

const db = () => fixture.env.DB
async function inbox() { return await (await fixture.request('/api/inbox')).json() as { branches: any[] } }
const get = async () => await (await fixture.request(`/api/branches/${id}/writing`)).json() as any
const put = async (text: string, baseSavedAt: string | null) => {
  const response = await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text, baseSavedAt })
  expect(response.status).toBe(200)
  return await response.json() as any
}
const startedAt = async () => (await db().prepare("SELECT draft_started_at AS at FROM reply_branches WHERE workspace_id='a' AND id=?").bind(id).first<{ at: string | null }>())!.at

it('saves, reads back and clears a draft', async () => {
  expect(await get()).toMatchObject({ branch: { id }, draft: null })
  const saved = await put('Hello', null)
  expect(saved).toEqual({ saved: true, savedAt: expect.any(String) })
  expect((await get()).draft).toEqual({ text: 'Hello', savedAt: saved.savedAt })
  const started = await startedAt()
  expect(started).toBe(saved.savedAt)
  const again = await put('Hello there', saved.savedAt)
  expect(await startedAt()).toBe(started)
  expect(await put('', again.savedAt)).toEqual({ saved: true, savedAt: null })
  expect((await get()).draft).toBeNull()
  expect(await startedAt()).toBeNull()
})

it('does not overwrite a newer draft from another device', async () => {
  const first = await put('one', null)
  const second = await put('two', first.savedAt)
  expect(await put('three', first.savedAt)).toEqual({ saved: false, text: 'two', savedAt: second.savedAt })
  expect((await get()).draft.text).toBe('two')
})

it('keeps draft text out of the Home list', async () => {
  await put('secret words', null)
  const body = await inbox()
  expect(body.branches[0].hasDraft).toBe(1)
  expect(JSON.stringify(body)).not.toContain('secret words')
})

it('drops hasDraft once their newer reply is in', async () => {
  await put('mine', null)
  await db().prepare("UPDATE reply_branches SET last_activity_at='2999-01-01T00:00:00.000Z' WHERE workspace_id='a' AND id=?").bind(id).run()
  expect((await inbox()).branches[0].hasDraft).toBe(0)
})

it('replied moves the turn and keeps the draft', async () => {
  const saved = await put('kept', null)
  const response = await fixture.request(`/api/branches/${id}/replied`, 'POST')
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ id, status: 'their_turn' })
  expect((await get()).draft).toEqual({ text: 'kept', savedAt: saved.savedAt })
})

it('refuses another account and text over 100,000 characters', async () => {
  expect((await fixture.request(`/api/branches/${id}/writing`, 'GET', undefined, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text: 'x', baseSavedAt: null }, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/replied`, 'POST', undefined, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text: 'x'.repeat(100_001), baseSavedAt: null })).status).toBe(400)
  expect((await get()).draft).toBeNull()
  expect((await put('x'.repeat(100_000), null)).saved).toBe(true)
})

// Their last reply, read from the simulated Tumblr.
async function tumblrThread() {
  const sim = new TumblrSim()
  sim.account('a')
  globalThis.fetch = sim.fetch as typeof fetch
  const opener = sim.start('a', 'Ann lit the lamp.')
  return { sim, opener }
}
async function track(sim: TumblrSim, postId: string, partner?: string) {
  const response = await fixture.request('/api/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(postId), ...(partner ? { partnerBlogIdentifier: `${partner}.tumblr.com` } : {}) })
  expect(response.status).toBe(201)
  return (await inbox()).branches.find(branch => branch.rootBlogId !== 'manual')?.id as string
}
const latest = (branchId: string, tenant = 'a') => fixture.request(`/api/branches/${branchId}/latest-post`, 'GET', undefined, tenant)
const long = `${'word '.repeat(3999)}theend`

it('returns a long reply whole, saves none of it and leaves recap quotes as short as before', async () => {
  const { sim, opener } = await tumblrThread()
  const reply = sim.reply('bea', opener, long)
  const branchId = await track(sim, reply)
  const response = await latest(branchId)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ blog: 'bea.tumblr.com', text: long, url: sim.url(reply), isOpener: false })
  const columns = await db().prepare('SELECT * FROM reply_branches WHERE workspace_id=\'a\' AND id=?').bind(branchId).first()
  expect(JSON.stringify(columns)).not.toContain('word '.repeat(200))
  const client = (await threadClient(fixture.env, 'a', 'character-a'))!
  expect((await client.getPost('bea.tumblr.com', reply)).chain!.at(-1)!.text).toHaveLength(6000)
  const recap = await (await fixture.request(`/api/branches/${branchId}/recap`)).json() as any
  expect(recap.latest.at(-1).text.length).toBeLessThan(1000)
})

it('returns the opening post while nobody has replied', async () => {
  const { sim } = await tumblrThread()
  const opener = sim.start('bea', 'Bea lit the lamp.')
  const branchId = await track(sim, opener, 'bea')
  expect(await (await latest(branchId)).json()).toEqual({ blog: 'bea.tumblr.com', text: 'Bea lit the lamp.', url: sim.url(opener), isOpener: true })
})

it('returns empty text for a picture-only reply', async () => {
  const { sim, opener } = await tumblrThread()
  const branchId = await track(sim, sim.reply('bea', opener, ''))
  expect(await (await latest(branchId)).json()).toMatchObject({ text: '', isOpener: false })
})

it('says when there is nothing to read: added by hand, deleted, disconnected or another account', async () => {
  const manual = await latest(id)
  expect(manual.status).toBe(409)
  const { sim, opener } = await tumblrThread()
  const reply = sim.reply('bea', opener, 'Bea saw it.')
  const branchId = await track(sim, reply)
  expect((await latest(branchId, 'b')).status).toBe(404)
  sim.delete(reply)
  const gone = await latest(branchId)
  expect(gone.status).toBe(404)
  expect(await gone.text()).toBe('That post is gone from Tumblr.')
  await db().prepare("UPDATE tumblr_connections SET status='disconnected' WHERE workspace_id='a'").run()
  expect((await latest(branchId)).status).toBe(409)
})

it("shows the partner's reply when the writer posted last", async () => {
  const { sim, opener } = await tumblrThread()
  const theirs = sim.reply('bea', opener, 'Bea saw it from the boat.')
  const mine = sim.reply('a', theirs, 'Ann called down to her.')
  const branchId = await track(sim, mine, 'bea')
  await db().prepare("UPDATE reply_branches SET latest_post_id=?, last_poster='a.tumblr.com' WHERE workspace_id='a' AND id=?").bind(mine, branchId).run()
  expect(await (await latest(branchId)).json()).toEqual({ blog: 'bea.tumblr.com', text: 'Bea saw it from the boat.', url: sim.url(theirs), isOpener: false })
})

it("keeps the writer's own post when nobody else is in the chain", async () => {
  const { sim, opener } = await tumblrThread()
  await track(sim, opener)
  // An opener by the writer with no partner gets no branch from the import, so add one.
  await db().prepare("INSERT INTO reply_branches (id,workspace_id,starter_id) SELECT 'mine',workspace_id,id FROM starters WHERE workspace_id='a' AND root_post_id=?").bind(opener).run()
  expect(await (await latest('mine')).json()).toEqual({ blog: 'a.tumblr.com', text: 'Ann lit the lamp.', url: sim.url(opener), isOpener: true })
})

it.each([500])('calls a Tumblr %i an outage, not a missing post', async status => {
  const { sim, opener } = await tumblrThread()
  const branchId = await track(sim, sim.reply('bea', opener, 'Bea saw it.'), 'bea')
  globalThis.fetch = (async () => new Response('{}', { status })) as typeof fetch
  const response = await latest(branchId)
  expect(response.status).toBe(502)
  expect(await response.text()).toBe("Tumblr didn't answer. Try again in a minute.")
})

it('asks to connect again when Tumblr refuses the token', async () => {
  const { sim, opener } = await tumblrThread()
  const branchId = await track(sim, sim.reply('bea', opener, 'Bea saw it.'), 'bea')
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch
  const response = await latest(branchId)
  expect(response.status).toBe(409)
  expect(await response.text()).toBe('Connect Tumblr again to read their reply here.')
})
