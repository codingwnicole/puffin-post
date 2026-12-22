// "Story so far": the real import route, the real Tumblr sync, a simulated Tumblr and a stand-in model.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import threads from '../fixtures/summary-threads.json'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'
import { runRefreshBatch } from '../../src/refresh/runner'
import { DAILY_NEURONS, runSummaries } from '../../src/summaries/runner'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let sim: TumblrSim
let prompts: string[]
let answer: (prompt: string) => unknown | Promise<unknown>
let now = Date.parse('2026-12-22T12:00:00.000Z')
let runs = 0

beforeEach(async () => {
  fixture = await trackingFixture()
  sim = new TumblrSim()
  sim.account('a')
  globalThis.fetch = sim.fetch as typeof fetch
  prompts = []
  // Repeats how many posts it was shown, so a test can tell one version from the next.
  answer = prompt => ({ card: `card after ${[...prompt.matchAll(/\[Post (\d+) by/g)].at(-1)![1]}`, story: `${prompts.length} calls so far`, now: '', open: [] })
  fixture.env.AI = { run: async (_model: string, input: any) => {
    const prompt = input.messages[1].content as string
    prompts.push(prompt)
    return { choices: [{ message: { content: JSON.stringify(await answer(prompt)) } }], usage: { prompt_tokens: 500, completion_tokens: 100 } }
  } }
}, 30_000)
afterEach(async () => { vi.restoreAllMocks(); await fixture?.dispose() })

const db = () => fixture.env.DB
const later = (minutes: number) => { now += minutes * 60_000 }
async function sync() {
  runs += 1
  sim.tick(60)
  await runRefreshBatch(fixture.env, new Date(sim.tick(60) * 1000), 60, { fetchBudget: 400, workspaceId: 'a', runId: `sum-${runs}` })
}
const summarise = () => runSummaries(fixture.env, new Date(now))
const turnOn = async () => expect((await fixture.request('/api/settings/summaries', 'PUT', { on: true })).status).toBe(200)
async function track(rootId: string, partner: string) {
  const response = await fixture.request('/api/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(rootId), partnerBlogIdentifier: `${partner}.tumblr.com` })
  expect(response.status).toBe(201)
  await sync()
}
/** Two posts, tracked and synced: the smallest thread worth summarising. */
async function thread(partner = 'bea') {
  const one = sim.start('a', 'Ann lit the lamp.')
  const two = sim.reply(partner, one, 'Bea saw it from the boat.')
  await track(one, partner)
  return { one, two }
}
async function inbox(tenant = 'a') {
  const body = await (await fixture.request('/api/inbox', 'GET', undefined, tenant)).json() as { branches: any[] }
  return body.branches
}
const branch = async () => (await inbox())[0]

it('does nothing until the writer turns it on', async () => {
  await thread()
  await summarise()
  expect(prompts).toHaveLength(0)
  expect(await branch()).toMatchObject({ summariesOn: 0, summaryCard: null })
})

it('sends nothing from a shared workspace, even one that opted in before it was shared', async () => {
  await turnOn(); await thread()
  await db().prepare("INSERT INTO memberships (workspace_id,user_id,role) SELECT 'a', user_id, 'member' FROM memberships WHERE workspace_id<>'a' LIMIT 1").run()
  await summarise()
  expect(prompts).toEqual([])
  expect((await (await fixture.request('/api/settings')).json() as any).summaries).toEqual({ available: false, on: false })
  expect((await fixture.request('/api/settings/summaries', 'PUT', { on: true })).status).toBe(409)
  expect((await fixture.request('/api/settings/summaries', 'PUT', { on: false })).status).toBe(200)
})
it('writes a summary in the background and shows it in the inbox', async () => {
  await turnOn(); await thread()
  expect(await summarise()).toMatchObject({ written: 1, failed: 0 })
  expect(prompts[0]).toContain('Ann lit the lamp.')
  expect(prompts[0]).toContain('Bea saw it from the boat.')
  expect(await branch()).toMatchObject({ summariesOn: 1, summaryCard: 'card after 2', summaryBody: '1 calls so far', summaryBehind: 0, summaryGaps: 0, summaryEditedAt: null })
})

it('leaves a thread alone until someone posts, then sends only the new post', async () => {
  await turnOn()
  const { two } = await thread()
  await summarise(); later(30); await sync(); await summarise()
  expect(prompts).toHaveLength(1)
  sim.reply('a', two, 'Ann called down to her.')
  await sync(); await summarise()
  expect(prompts).toHaveLength(2)
  expect(prompts[1]).toContain('Recap so far:\n1 calls so far')
  expect(prompts[1]).toContain('[Post 3 by a]\nAnn called down to her.')
  expect(prompts[1]).not.toContain('Ann lit the lamp.')
  const row = await db().prepare("SELECT post_count AS n, method FROM thread_summaries WHERE workspace_id='a'").first<{ n: number; method: string }>()
  expect(row).toMatchObject({ n: 3 })
  expect(row!.method).toMatch(/gemma.*#1$/)
})

it('never overwrites an edited summary, says when a post came in after it, and continues from the edit when asked', async () => {
  await turnOn()
  const { two } = await thread()
  await summarise()
  const id = (await branch()).id
  expect((await fixture.request(`/api/branches/${id}/summary`, 'PUT', { card: 'My line', body: 'My words' })).status).toBe(200)
  sim.reply('a', two, 'Ann called down to her.')
  await sync(); later(60); await summarise()
  expect(prompts).toHaveLength(1)
  expect(await branch()).toMatchObject({ summaryCard: 'My line', summaryBody: 'My words', summaryBehind: 1 })
  const resumed = await fixture.request(`/api/branches/${id}/summary`, 'POST', { fresh: false })
  expect(resumed.status).toBe(200)
  expect(prompts[1]).toContain('Recap so far:\nMy words')
  expect(prompts[1]).toContain('Ann called down to her.')
  expect(await branch()).toMatchObject({ summaryCard: 'card after 3', summaryEditedAt: null, summaryBehind: 0 })
})

it('keeps an edit that lands while the model is still writing', async () => {
  await turnOn(); await thread()
  const id = (await branch()).id
  answer = async () => { await fixture.request(`/api/branches/${id}/summary`, 'PUT', { card: 'Mine', body: 'Mine too' }); return { card: 'late', story: 'late', now: '', open: [] } }
  await summarise()
  expect(await branch()).toMatchObject({ summaryCard: 'Mine', summaryBody: 'Mine too' })
})

it('removes a summary for good until the writer asks for one again', async () => {
  await turnOn()
  const { two } = await thread()
  await summarise()
  const id = (await branch()).id
  expect((await fixture.request(`/api/branches/${id}/summary`, 'DELETE')).status).toBe(200)
  sim.reply('a', two, 'Ann called down to her.')
  await sync(); later(60); await summarise()
  expect(await branch()).toMatchObject({ summaryCard: null, summaryBody: null, summaryOff: 1 })
  expect(prompts).toHaveLength(1)
  expect((await fixture.request(`/api/branches/${id}/summary`, 'POST', { fresh: true })).status).toBe(200)
  expect(prompts[1]).toContain('Ann lit the lamp.')
  expect(await branch()).toMatchObject({ summaryCard: 'card after 3', summaryOff: 0 })
})

it('keeps the old summary when the model fails, waits longer each time, and then recovers', async () => {
  await turnOn()
  const { two } = await thread()
  await summarise()
  sim.reply('a', two, 'Ann called down to her.')
  await sync()
  answer = () => { throw new Error('model down') }
  expect(await summarise()).toMatchObject({ written: 0, failed: 1 })
  expect(await branch()).toMatchObject({ summaryCard: 'card after 2', summaryBehind: 1, summaryFailed: 1, latestReplyExcerpt: expect.stringContaining('Ann called') })
  await summarise(); expect(prompts).toHaveLength(2)
  later(31); await summarise(); expect(prompts).toHaveLength(3)
  later(31); await summarise(); expect(prompts).toHaveLength(3)
  answer = () => ({ card: 'back', story: 'back', now: '', open: [] })
  later(31); await summarise()
  expect(await branch()).toMatchObject({ summaryCard: 'back', summaryBehind: 0, summaryFailed: 0 })
  expect((await db().prepare('SELECT COUNT(*) AS n FROM thread_summaries').first<{ n: number }>())!.n).toBe(1)
})

it('sends no notifications, whether it works or fails', async () => {
  await turnOn(); await thread(); await summarise()
  answer = () => { throw new Error('model down') }
  sim.reply('a', (await branch()).latestPostId, 'More.'); await sync(); sim.calls.length = 0
  const push = vi.spyOn(globalThis, 'fetch')
  await summarise()
  expect(push.mock.calls.every(call => String(call[0]).startsWith('https://api.tumblr.com/v2/blog/'))).toBe(true)
})

it('stops at the free daily allowance without blaming the thread, and carries on the next day', async () => {
  await turnOn(); await thread()
  await db().prepare('INSERT INTO summary_usage (day,neurons) VALUES (?,?)').bind(new Date(now).toISOString().slice(0, 10), DAILY_NEURONS).run()
  expect(await summarise()).toMatchObject({ written: 0, failed: 0 })
  expect(prompts).toHaveLength(0)
  expect(await branch()).toMatchObject({ summaryFailed: 0 })
  later(24 * 60); await summarise()
  expect((await branch()).summaryCard).toBe('card after 2')
})

it('records what each call really cost', async () => {
  await turnOn(); await thread(); await summarise()
  expect((await db().prepare('SELECT neurons FROM summary_usage').first<{ neurons: number }>())!.neurons).toBe(Math.ceil((500 * 9091 + 100 * 27273) / 1e6))
})

it('asks the model once when two runs overlap', async () => {
  await turnOn(); await thread()
  await Promise.all([summarise(), summarise()])
  expect(prompts).toHaveLength(1)
})

it('leaves out an RP the writer has switched off', async () => {
  await turnOn(); await thread()
  const group = await (await fixture.request('/api/rp-groups', 'POST', { name: 'Harbour' })).json() as { id: string }
  await fixture.request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
  expect((await fixture.request(`/api/rp-groups/${group.id}/summaries`, 'PUT', { on: false })).status).toBe(200)
  await summarise()
  expect(prompts).toHaveLength(0)
  expect(await branch()).toMatchObject({ summariesOn: 0 })
  await fixture.request(`/api/rp-groups/${group.id}/summaries`, 'PUT', { on: true })
  await summarise()
  expect(prompts).toHaveLength(1)
})

it('turning summaries off deletes the automatic ones and keeps what the writer wrote', async () => {
  await turnOn(); await thread('bea'); await thread('cal'); await summarise()
  const [first] = await inbox()
  await fixture.request(`/api/branches/${first.id}/summary`, 'PUT', { card: 'Mine', body: 'Mine' })
  expect((await fixture.request('/api/settings/summaries', 'PUT', { on: false })).status).toBe(200)
  expect((await inbox()).map(row => row.summaryCard).sort()).toEqual(['Mine', null])
})

it('keeps each partner’s branch of one starter separate', async () => {
  await turnOn()
  const { root, a, b } = threads.branching
  const start = sim.start('a', root[1])
  for (const [partner, replies] of [['ninth-bell', a], ['marrow-tide', b]] as const) {
    const id = sim.reply(partner, start, replies[0][1])
    sim.reply('a', id, replies[1][1])
    await track(start, partner)
  }
  await summarise()
  expect(prompts).toHaveLength(2)
  const osric = prompts.find(prompt => prompt.includes('Osric'))!, juno = prompts.find(prompt => prompt.includes('Juno'))!
  expect(osric).not.toContain('Juno'); expect(juno).not.toContain('Osric')
  for (const prompt of [osric, juno]) expect(prompt).toContain('The night market only sells')
})

it('says when posts are missing', async () => {
  await turnOn()
  const one = sim.start('a', 'one'), two = sim.reply('bea', one, 'two', { trail: 'none' })
  const three = sim.reply('a', two, 'three', { trail: 'none' }), four = sim.reply('bea', three, 'four', { trail: 'parent' })
  await track(one, 'bea')
  expect((await branch()).latestPostId).toBe(four)
  sim.delete(two)
  await summarise()
  expect(prompts[0]).toContain('Some posts here are missing')
  expect(prompts[0]).not.toContain('two')
  expect(await branch()).toMatchObject({ summaryGaps: 1 })
})

it('stops for everyone when Tumblr asks to slow down', async () => {
  await turnOn(); await thread('bea'); await thread('cal')
  let calls = 0
  globalThis.fetch = (async () => { calls += 1; return new Response('{}', { status: 429, headers: { 'Retry-After': '120' } }) }) as typeof fetch
  await summarise(); later(1); await summarise()
  expect(calls).toBe(1)
  expect(await branch()).toMatchObject({ summaryFailed: 0 })
})

it('takes turns between writers instead of finishing one person’s backlog first', async () => {
  await turnOn()
  for (const partner of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']) await thread(partner)
  await fixture.request('/api/settings/summaries', 'PUT', { on: true }, 'b')
  sim.blog('b')
  const root = sim.start('b', 'Bo waited.'), reply = sim.reply('zed', root, 'Zed did not.')
  await db().batch([
    db().prepare("INSERT INTO starters (id,workspace_id,character_id,source,root_post_id,root_blog_id,title,thread_root_id,thread_root_blog_id) VALUES ('sb','b','character-b','tumblr',?,'b.tumblr.com','t',?,'b.tumblr.com')").bind(root, root),
    db().prepare("INSERT INTO reply_branches (id,workspace_id,starter_id,status,latest_post_id,last_poster,last_activity_at,created_at) VALUES ('bb','b','sb','your_turn',?,'zed.tumblr.com','2020-01-01T00:00:00.000Z','2020-01-01T00:00:00.000Z')").bind(reply),
  ])
  await summarise()
  expect(prompts.some(prompt => prompt.includes('Bo waited.'))).toBe(true)
  expect(prompts.length).toBeLessThan(8)
})

it('keeps summaries inside the workspace', async () => {
  await turnOn(); await thread(); await summarise()
  const id = (await branch()).id
  for (const [method, body] of [['PUT', { card: 'x', body: 'x' }], ['DELETE', undefined], ['POST', { fresh: true }]] as const) {
    expect((await fixture.request(`/api/branches/${id}/summary`, method, body, 'b')).status).toBe(404)
  }
  expect(await inbox('b')).toEqual([])
  expect(await branch()).toMatchObject({ summaryCard: 'card after 2' })
})

it('exports summaries and deletes them with the thread and the account', async () => {
  await turnOn(); await thread(); await summarise()
  expect(await (await fixture.request('/api/export.csv')).text()).toContain('card after 2')
  const { starterId } = await branch()
  await fixture.request(`/api/starters/${starterId}`, 'DELETE')
  const count = async () => (await db().prepare('SELECT COUNT(*) AS n FROM thread_summaries').first<{ n: number }>())!.n
  expect(await count()).toBe(0)
  await thread('cal'); await summarise(); expect(await count()).toBe(1)
  expect((await fixture.request('/api/settings/account', 'DELETE', { confirm: 'DELETE' })).status).toBe(204)
  expect(await count()).toBe(0)
})

it('cannot be turned on where no model is set up', async () => {
  delete fixture.env.AI
  expect((await fixture.request('/api/settings/summaries', 'PUT', { on: true })).status).toBe(409)
  expect(await (await fixture.request('/api/settings')).json()).toMatchObject({ summaries: { available: false, on: false } })
  expect(await summarise()).toMatchObject({ written: 0, failed: 0 })
})

it('limits how often a writer can ask for a rewrite', async () => {
  await turnOn(); await thread()
  const id = (await branch()).id
  const statuses: number[] = []
  for (let n = 0; n < 11; n++) statuses.push((await fixture.request(`/api/branches/${id}/summary`, 'POST', { fresh: true })).status)
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200))
  expect(statuses[10]).toBe(429)
})

it('says so when a summary asked for by hand could not be written, and keeps the old text', async () => {
  await turnOn(); await thread(); await summarise()
  const { id } = await branch()
  answer = () => { throw new Error('model down') }
  const response = await fixture.request(`/api/branches/${id}/summary`, 'POST', { fresh: true })
  expect(response.status).toBe(503)
  expect(await response.text()).toContain('We will try again')
  expect(await branch()).toMatchObject({ summaryCard: 'card after 2', summaryFailed: 1 })
})

it('the recap quotes the thread without AI and saves nothing', async () => {
  const { two } = await thread()
  const three = sim.reply('a', two, 'Ann waved.\n\n"Come in," she said.')
  sim.reply('bea', three, 'Bea tied up the boat.')
  await sync()
  const { id } = await branch()
  const dump = async () => JSON.stringify([await db().prepare('SELECT * FROM thread_summaries').all().then(r => r.results), await db().prepare('SELECT * FROM reply_branches').all().then(r => r.results), await db().prepare('SELECT * FROM starters').all().then(r => r.results)])
  const before = await dump()
  const response = await fixture.request(`/api/branches/${id}/recap`)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ posts: 4, gaps: false, opening: { blog: 'a.tumblr.com', text: 'Ann lit the lamp.' },
    latest: [{ blog: 'a.tumblr.com', text: 'Ann waved.\n"Come in," she said.' }, { blog: 'bea.tumblr.com', text: 'Bea tied up the boat.' }] })
  expect(await dump()).toBe(before)
  expect(prompts).toEqual([])
  expect((await fixture.request(`/api/branches/${id}/recap`, 'GET', undefined, 'b')).status).toBe(404)
})
it('the recap waits when Tumblr has asked everyone to slow down', async () => {
  await thread()
  const { id } = await branch()
  await db().prepare("INSERT INTO refresh_scheduler_state (id,rate_limited_until,updated_at) VALUES (1,?,'x') ON CONFLICT(id) DO UPDATE SET rate_limited_until=excluded.rate_limited_until").bind(new Date(Date.now() + 600_000).toISOString()).run()
  const calls = sim.calls.length
  expect((await fixture.request(`/api/branches/${id}/recap`)).status).toBe(503)
  expect(sim.calls.length).toBe(calls)
})
