// Latest-reply previews: read again when someone looks, cleared at three days. Simulated Tumblr.
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { sqlStatements } from './sql-statements'
import { TumblrSim } from './tumblr-sim'
import { runRefreshBatch } from '../../src/refresh/runner'
import { clearOldPreviews } from '../../src/tumblr/previews'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let sim: TumblrSim
let status: Record<string, number>

beforeEach(async () => {
  fixture = await trackingFixture()
  sim = new TumblrSim()
  sim.account('a')
  status = {}
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const down = Object.entries(status).find(([id]) => String(input).includes(`id=${id}`))
    return down ? new Response('', { status: down[1] }) : (sim.fetch as typeof fetch)(input, init)
  }) as typeof fetch
}, 30_000)
afterEach(async () => { vi.restoreAllMocks(); await fixture?.dispose() })

const db = () => fixture.env.DB
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
/** Tracks one thread per name; `latest` is the partner's post in it. */
async function track(...names: string[]) {
  const latest: Record<string, string> = {}
  for (const name of names) {
    const root = sim.start('a', `Opening for ${name}.`)
    latest[name] = sim.reply(name, root, `Reply from ${name}.`)
    expect((await fixture.request('/api/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(root), partnerBlogIdentifier: `${name}.tumblr.com` })).status).toBe(201)
  }
  await runRefreshBatch(fixture.env, new Date(sim.tick(60) * 1000), 60, { fetchBudget: 400, workspaceId: 'a', runId: 'previews' })
  return latest
}
const age = (post: string, readAt: string | null, text: string | null = 'Old text.') =>
  db().prepare('UPDATE reply_branches SET latest_reply_excerpt=?,latest_reply_read_at=? WHERE latest_post_id=?').bind(text, readAt, post).run()
async function rows() {
  const { branches } = await (await fixture.request('/api/inbox?includeArchived=true')).json() as { branches: any[] }
  return Object.fromEntries(branches.map(row => [row.latestPostId, { id: row.id, text: row.latestReplyExcerpt, due: row.previewDue }])) as Record<string, { id: string; text: string | null; due: number }>
}
const ask = (ids: string[], tenant = 'a') => fixture.request('/api/branches/previews', 'POST', { ids }, tenant)

it('reads only what is missing or two days old, and only for its owner', async () => {
  const post = await track('fresh', 'due', 'cleared', 'textless', 'gone', 'outage', 'archived')
  await age(post.fresh, hoursAgo(47)); await age(post.due, hoursAgo(49)); await age(post.cleared, null, null)
  await age(post.textless, hoursAgo(200), null); await age(post.gone, hoursAgo(49)); await age(post.outage, hoursAgo(49)); await age(post.archived, hoursAgo(49))
  await db().prepare('UPDATE starters SET archived=1 WHERE id=(SELECT starter_id FROM reply_branches WHERE latest_post_id=?)').bind(post.archived).run()
  sim.delete(post.gone); status[post.outage] = 503
  const before = await rows(), due = Object.keys(before).filter(id => before[id].due).sort()
  expect(due).toEqual([post.due, post.cleared, post.gone, post.outage].sort())

  const ids = Object.values(before).map(row => row.id)
  sim.calls = []
  expect(await (await ask(ids, 'b')).json()).toEqual({ previews: {} })
  expect(sim.calls).toEqual([])

  const { previews } = await (await ask(ids)).json() as { previews: Record<string, string | null> }
  expect(previews).toEqual({ [before[post.due].id]: 'Reply from due.', [before[post.cleared].id]: 'Reply from cleared.', [before[post.gone].id]: null })
  const after = await rows()
  expect(after[post.due]).toMatchObject({ text: 'Reply from due.', due: 0 })
  expect(after[post.gone]).toMatchObject({ text: null, due: 0 })
  expect(after[post.outage]).toMatchObject({ text: 'Old text.', due: 1 })
  expect(after[post.fresh].text).toBe('Old text.')

  await clearOldPreviews(db(), new Date(Date.now() + 23 * 3_600_000))
  const cleared = await rows()
  expect([cleared[post.outage].text, cleared[post.archived].text]).toEqual([null, null])
  expect(cleared[post.due].text).toBe('Reply from due.')
}, 60_000)

it('stops when Tumblr says slow down, during a pause, and at the site’s daily limit', async () => {
  const post = await track('bea')
  await age(post.bea, null, null)
  const [{ id }] = Object.values(await rows())
  status[post.bea] = 429
  expect((await ask([id])).status).toBe(503)
  status = {}
  sim.calls = []
  await db().prepare("INSERT OR REPLACE INTO refresh_scheduler_state (id,rate_limited_until,updated_at) VALUES (1,?,'x')").bind(hoursAgo(-1)).run()
  expect((await ask([id])).status).toBe(503)
  await db().prepare('UPDATE refresh_scheduler_state SET rate_limited_until=NULL WHERE id=1').run()
  await db().prepare("INSERT OR REPLACE INTO rate_limits (key,count,window_start) VALUES ('previews:site-day',2000,?)").bind(hoursAgo(1)).run()
  expect((await ask([id])).status).toBe(429)
  expect(sim.calls).toEqual([])
  expect((await ask(Array.from({ length: 21 }, (_, n) => `b${n}`))).status).toBe(400)
}, 60_000)

it('never copies the opening post into a premise, and the migration clears only untouched copies', async () => {
  const root = sim.start('a', 'The lighthouse went dark at noon.')
  sim.reply('bea', root, 'Bea saw it.')
  const made = await (await fixture.request('/api/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(root), partnerBlogIdentifier: 'bea.tumblr.com' })).json() as { id: string }
  expect((await fixture.request(`/api/starters/${made.id}/reparse`, 'POST')).status).toBe(200)
  const stored = async (id = made.id) => JSON.stringify(await db().prepare('SELECT * FROM starters WHERE id=?').bind(id).first())
  expect(await stored()).not.toContain('lighthouse')

  const copy = (extra = '') => db().prepare(`UPDATE starters SET premise='lighthouse',premise_source='root_starter',premise_evidence='lighthouse',description='lighthouse',description_source='root_starter',description_evidence='lighthouse'${extra} WHERE id=?`).bind(made.id).run()
  const migrate = async () => { for (const sql of sqlStatements(await readFile('src/db/migrations/0052_clear_copied_premises.sql', 'utf8'))) await db().prepare(sql).run() }
  await copy(); await migrate()
  expect(await stored()).not.toContain('lighthouse')
  await copy(",premise_manual_override_at='x',description_manual_override_at='x'"); await migrate()
  expect(await stored()).toContain('"premise":"lighthouse"')
}, 60_000)
