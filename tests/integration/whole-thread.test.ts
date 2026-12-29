import { afterEach, beforeEach, expect, it } from 'vitest'
import { blogMetadata } from '../../src/tumblr/client'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let sim: TumblrSim
beforeEach(async () => {
  fixture = await trackingFixture()
  sim = new TumblrSim()
  sim.account('a', 'a-side')
  globalThis.fetch = sim.fetch as typeof fetch
  await db().prepare("UPDATE tumblr_connections SET account_metadata_json=? WHERE workspace_id='a'")
    .bind(JSON.stringify(blogMetadata(['a', 'a-side'].map(name => ({ identifier: `${name}.tumblr.com`, uuid: `t:${name}-uuid` }))))).run()
}, 30_000)
afterEach(async () => { await fixture?.dispose() })

const db = () => fixture.env.DB
async function track(postId: string) {
  const response = await fixture.request('/api/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(postId), partnerBlogIdentifier: 'bea.tumblr.com' })
  expect(response.status).toBe(201)
  return (await (await fixture.request('/api/inbox')).json() as any).branches.find((branch: any) => branch.rootBlogId !== 'manual').id as string
}
const read = (id: string, tenant = 'a') => fixture.request(`/api/branches/${id}/thread`, 'GET', undefined, tenant)
async function everything() {
  const tables = await db().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite!_%' ESCAPE '!' AND name NOT LIKE '!_cf!_%' ESCAPE '!' AND name<>'rate_limits' ORDER BY name").all<{ name: string }>()
  return JSON.stringify(await Promise.all(tables.results.map(async ({ name }) => [name, (await db().prepare(`SELECT * FROM "${name}"`).all()).results])))
}

it('returns every post in order, whole, marks the writer\'s own and saves none of it', async () => {
  const long = `${'word '.repeat(1599)}theend`
  const ids = [sim.start('a', 'Ann lit the lamp.')]
  for (const [blog, text] of [['bea', long], ['a', 'Ann waved.'], ['bea', 'Bea waved back.'], ['a-side', 'Cass rowed out.'], ['bea', 'Bea laughed.']] as const) ids.push(sim.reply(blog, ids.at(-1)!, text))
  const id = await track(ids.at(-1)!)
  const before = await everything()
  const response = await read(id)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const body = await response.json() as any
  expect(body).toMatchObject({ characterName: expect.any(String), title: expect.any(String), gaps: false })
  expect(body.posts.map((post: any) => post.url)).toEqual(ids.map(each => sim.url(each)))
  expect(body.posts.map((post: any) => post.mine)).toEqual([true, false, true, false, true, false])
  expect(body.posts[1]).toEqual({ blog: 'bea.tumblr.com', text: long, url: sim.url(ids[1]), mine: false })
  expect(long).toHaveLength(8001)
  expect(await everything()).toBe(before)
  await db().prepare("UPDATE starters SET archived=1, finished_at='2026-12-01T00:00:00.000Z' WHERE workspace_id='a'").run()
  expect((await read(id)).status).toBe(200)
  await db().prepare("UPDATE reply_branches SET status='archived', archived_at='2026-12-01T00:00:00.000Z' WHERE workspace_id='a'").run()
  expect((await read(id)).status).toBe(200)
  expect((await read(id, 'b')).status).toBe(404)
})

it("keeps an ask's question apart from the writer's answer", async () => {
  const opener = sim.start('a', 'unused')
  const id = await track(sim.reply('bea', opener, 'Bea saw it.'))
  const npf = sim.npf.bind(sim)
  sim.npf = post => {
    const raw = npf(post) as any
    raw.trail[0] = { ...raw.trail[0], content: [{ type: 'text', text: 'Did you see the lamp?' }, { type: 'text', text: 'Ann saw it.' }], layout: [{ type: 'ask', blocks: [0] }] }
    return raw
  }
  const body = await (await read(id)).json() as any
  expect(body.posts[0]).toMatchObject({ mine: true, text: 'Did you see the lamp?\nAnn saw it.', own: 'Ann saw it.' })
})

it('marks a gap where a deleted post was trimmed from the trail', async () => {
  const opener = sim.start('a', 'Ann lit the lamp.')
  const theirs = sim.reply('bea', opener, 'Bea saw it.')
  const mine = sim.reply('a', theirs, 'Ann called down.')
  const last = sim.reply('bea', mine, 'Bea called up.', { trail: 'none' })
  const id = await track(last)
  sim.delete(mine)
  const body = await (await read(id)).json() as any
  expect(body.gaps).toBe(true)
  expect(body.posts.at(-1)).toMatchObject({ text: 'Bea called up.', gapBefore: true })
  sim.delete(last)
  expect((await read(id)).status).toBe(404)
})

it('refuses a thread added by hand, and a twenty-first read in an hour', async () => {
  expect((await fixture.request('/api/starters', 'POST', { characterId: 'character-a', title: 'Lamp' })).status).toBe(201)
  const manual = (await (await fixture.request('/api/inbox')).json() as any).branches[0].id
  expect((await read(manual)).status).toBe(409)
  const opener = sim.start('a', 'Ann lit the lamp.')
  const id = await track(sim.reply('bea', opener, 'Bea saw it.'))
  for (let n = 0; n < 20; n++) expect((await read(id)).status).toBe(200)
  expect((await read(id)).status).toBe(429)
}, 30_000)

it('keeps picture-only posts, and says to connect again when Tumblr refuses the token', async () => {
  const opener = sim.start('a', 'Ann lit the lamp.')
  const theirs = sim.reply('bea', opener, '')
  const mine = sim.reply('a', theirs, '')
  const id = await track(sim.reply('bea', mine, 'Bea saw it.'))
  const body = await (await read(id)).json() as any
  expect(body.posts.map((post: any) => [post.url, post.text])).toEqual([[sim.url(opener), 'Ann lit the lamp.'], [sim.url(theirs), ''], [sim.url(mine), ''], [expect.any(String), 'Bea saw it.']])
  const recap = await (await fixture.request(`/api/branches/${id}/recap`)).json() as any
  expect(recap.posts).toBe(2)
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch
  const refused = await read(id)
  expect(refused.status).toBe(409)
  expect(await refused.text()).toBe('Connect Tumblr again to read this thread.')
})

it('claims no post as the writer\'s own in a shared workspace, where a connected blog may be a partner\'s', async () => {
  const opener = sim.start('a', 'Ann lit the lamp.')
  const id = await track(sim.reply('bea', opener, 'Bea saw it.'))
  await db().prepare("INSERT INTO memberships (workspace_id,user_id,role) VALUES ('a','b','member')").run()
  const body = await (await read(id)).json() as any
  expect(body.posts.map((post: any) => post.mine)).toEqual([false, false])
})
