import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'
import { runRefreshBatch } from '../../src/refresh/runner'

// One writer (workspace a) with a primary blog and two muse sideblogs, writing
// with several partners who use sideblogs of their own, across parallel RPs.
// Everything runs through the real import route and the real cron sync.

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let sim: TumblrSim
let runs = 0

beforeEach(async () => {
  fixture = await trackingFixture()
  sim = new TumblrSim()
  sim.account('a', 'a-ava', 'a-bo')
  for (const partner of ['steph', 'steph-kit', 'p2-muse', 'p3']) sim.blog(partner)
  globalThis.fetch = sim.fetch as typeof fetch
  const db = fixture.env.DB
  const uuids = Object.fromEntries(['a', 'a-ava', 'a-bo'].map(name => [sim.blog(name).uuid, `${name}.tumblr.com`]))
  await db.batch([
    db.prepare("UPDATE tumblr_connections SET account_metadata_json=? WHERE id='connection-a'")
      .bind(JSON.stringify({ blogs: ['a.tumblr.com', 'a-ava.tumblr.com', 'a-bo.tumblr.com'], uuids, refreshedAt: '2026-01-01T00:00:00.000Z' })),
    db.prepare("INSERT INTO characters (id,workspace_id,name) VALUES ('ava','a','Ava Reyes'),('bo','a','Bo')"),
    db.prepare("INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label) VALUES ('cb-ava','a','ava','connection-a','a-ava.tumblr.com','a-ava'),('cb-bo','a','bo','connection-a','a-bo.tumblr.com','a-bo')"),
  ])
}, 30_000)
afterEach(async () => { await fixture?.dispose() })

async function add(postId: string, characterId: string, partner?: string, extra: Record<string, unknown> = {}) {
  const response = await fixture.request('/api/starters', 'POST', { characterId, postUrl: sim.url(postId), ...(partner ? { partnerBlogIdentifier: `${partner}.tumblr.com` } : {}), ...extra })
  const body = await response.json() as { id: string; error?: string; starterAuthorStatus?: string }
  if (response.status !== 201) throw new Error(`add ${postId} -> ${response.status} ${JSON.stringify(body)}`)
  return body
}
async function sync() {
  runs += 1
  sim.tick(60)
  return runRefreshBatch(fixture.env, new Date((sim.tick(60)) * 1000), 60, { fetchBudget: 400, workspaceId: 'a', runId: `sim-${runs}` })
}
async function turns(starterId: string) {
  const rows = await fixture.env.DB.prepare(`SELECT p.blog_identifier AS partner, b.status, b.latest_post_id AS latest, b.latest_reply_excerpt AS excerpt, b.refresh_error AS error
    FROM reply_branches b JOIN partners p ON p.id=b.partner_id AND p.workspace_id=b.workspace_id WHERE b.workspace_id='a' AND b.starter_id=?`).bind(starterId).all<{ partner: string; status: string; latest: string; excerpt: string | null; error: string | null }>()
  return Object.fromEntries(rows.results.map(row => [row.partner.replace(/\.tumblr\.com$/, ''), row.status]))
}
async function starterRow(id: string) {
  return fixture.env.DB.prepare('SELECT starter_author_status AS author, starter_author_blog_id AS authorBlog, thread_root_id AS rootId, thread_root_blog_id AS rootBlog FROM starters WHERE id=?').bind(id).first<{ author: string; authorBlog: string; rootId: string; rootBlog: string }>()
}

it('a partner sideblog starter for a muse sideblog follows turns through import and sync', async () => {
  const root = sim.start('steph-kit', 'Who: Kit & Ava\nWhere: the docks\nThe fog rolled in.', ['ava'])
  const starter = await add(root, 'ava')
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn' })
  const mine = sim.reply('a-ava', root, 'Ava answers.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
  sim.reply('steph-kit', mine, 'Kit answers back.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn' })
})

it('pasting your own reply link (not the starter) keeps the partner as the starter author after sync', async () => {
  const root = sim.start('steph-kit', 'Who: Kit & Ava\nThe fog rolled in.')
  const mine = sim.reply('a-ava', root, 'Ava answers.', { trail: 'parent' })
  const starter = await add(mine, 'ava')
  expect((await starterRow(starter.id))).toMatchObject({ author: 'partner', rootId: root, rootBlog: 'steph-kit.tumblr.com' })
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
  await sync()
  expect((await starterRow(starter.id))?.author).toBe('partner')
  sim.reply('steph-kit', mine, 'Kit answers back.', { trail: 'none' })
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn' })
})

it('pasting the partner’s reply link tracks the real root and still detects your later reply', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nOpen starter.')
  const theirs = sim.reply('steph-kit', root, 'Kit arrives.', { trail: 'none' })
  const starter = await add(theirs, 'ava')
  expect(await starterRow(starter.id)).toMatchObject({ author: 'user', rootId: root, rootBlog: 'a-ava.tumblr.com' })
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn' })
  await sync()
  expect((await starterRow(starter.id))?.author).toBe('user')
  sim.reply('a-ava', theirs, 'Ava replies.', { trail: 'parent' })
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
})

it('an open starter answered by two partners on sideblogs keeps a separate turn for each', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nOpen starter at the market.')
  const p2 = sim.reply('p2-muse', root, 'P2 arrives.')
  sim.reply('steph-kit', root, 'Kit arrives.')
  const resolved = await (await fixture.request('/api/starters/resolve', 'POST', { postUrl: sim.url(root), characterId: 'ava' })).json() as { participants: string[]; suggestedPartner: string | null }
  expect(resolved.participants).toEqual(['p2-muse.tumblr.com', 'steph-kit.tumblr.com'])
  expect(resolved.suggestedPartner).toBeNull()
  const starter = await add(root, 'ava', 'p2-muse')
  await add(root, 'ava', 'steph-kit')
  expect(await turns(starter.id)).toEqual({ 'p2-muse': 'your_turn', 'steph-kit': 'your_turn' })
  sim.reply('a-ava', p2, 'Ava answers P2 only.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'p2-muse': 'their_turn', 'steph-kit': 'your_turn' })
})

it('the same partner sideblog in two parallel RPs with two different muses keeps them apart', async () => {
  const withAva = sim.start('steph-kit', 'Who: Kit & Ava\nScene one.')
  const withBo = sim.start('steph-kit', 'Who: Kit & Bo\nScene two.')
  const ava = await add(withAva, 'ava')
  const bo = await add(withBo, 'bo')
  expect(ava.id).not.toBe(bo.id)
  sim.reply('a-bo', withBo, 'Bo answers.')
  await sync()
  expect(await turns(ava.id)).toEqual({ 'steph-kit': 'your_turn' })
  expect(await turns(bo.id)).toEqual({ 'steph-kit': 'their_turn' })
})

it('two of your own muses writing together: the other muse is the partner', async () => {
  const root = sim.start('a-ava', 'Who: Ava & Bo\nThey meet.')
  const bo = sim.reply('a-bo', root, 'Bo answers.')
  const starter = await add(root, 'ava', 'a-bo')
  expect(await turns(starter.id)).toEqual({ 'a-bo': 'your_turn' })
  sim.reply('a-ava', bo, 'Ava again.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'a-bo': 'their_turn' })
})

it('a reply from the partner’s main blog does not count as the sideblog branch replying', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nScene.')
  const kit = sim.reply('steph-kit', root, 'Kit arrives.')
  const starter = await add(root, 'ava', 'steph-kit')
  const mine = sim.reply('a-ava', kit, 'Ava replies.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
  sim.reply('steph', mine, 'OOC from main, not a reply in character.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
})

it('a muse sideblog renamed on Tumblr keeps syncing without opening the Connections page', async () => {
  const root = sim.start('steph-kit', 'Who: Kit & Ava\nScene.')
  const starter = await add(root, 'ava')
  sim.rename('a-ava', 'a-ava-reborn')
  sim.reply('a-ava-reborn', root, 'Ava answers under the new name.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
})

it('a partner sideblog renamed on Tumblr keeps its branch', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nScene.')
  const kit = sim.reply('steph-kit', root, 'Kit arrives.')
  const starter = await add(root, 'ava', 'steph-kit')
  const mine = sim.reply('a-ava', kit, 'Ava replies.')
  await sync()
  sim.rename('steph-kit', 'steph-kit-v2')
  sim.reply('steph-kit-v2', mine, 'Kit replies after renaming.')
  await sync()
  expect(Object.values(await turns(starter.id))).toEqual(['your_turn'])
})

it('a gif-only reply never shows your older reply text as the latest excerpt', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nScene.')
  const kit1 = sim.reply('steph-kit', root, 'Kit first words.')
  const starter = await add(root, 'ava', 'steph-kit')
  const mine = sim.reply('a-ava', kit1, 'Ava replies.')
  sim.reply('steph-kit', mine, '')
  await sync()
  const row = await fixture.env.DB.prepare('SELECT latest_reply_excerpt AS excerpt, status FROM reply_branches WHERE starter_id=?').bind(starter.id).first<{ excerpt: string | null; status: string }>()
  expect(row?.status).toBe('your_turn')
  expect(row?.excerpt).not.toBe('Kit first words.')
})

it('a group thread chain (you → partner A → partner B → you) waits for the whole round before your turn', async () => {
  const root = sim.start('a-ava', 'Who: Ava, Kit, Mo\nGroup scene.')
  const kit = sim.reply('steph-kit', root, 'Kit.')
  const mo = sim.reply('p3', kit, 'Mo.')
  const starter = await add(root, 'ava', 'steph-kit')
  await add(root, 'ava', 'p3')
  // Kit and Mo have both posted since Ava's starter: Ava is up, shown once, on the last poster.
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn', p3: 'your_turn' })
  // Adding Mo moved Kit's branch to the chain's latest post, so its excerpt is Mo's post, not Kit's older one.
  const kitRow = await fixture.env.DB.prepare("SELECT b.latest_reply_excerpt AS excerpt FROM reply_branches b JOIN partners p ON p.id=b.partner_id WHERE b.starter_id=? AND p.blog_identifier='steph-kit.tumblr.com'").bind(starter.id).first<{ excerpt: string | null }>()
  expect(kitRow?.excerpt).not.toBe('Kit.')
  const ava = sim.reply('a-ava', mo, 'Ava answers the group.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn', p3: 'their_turn' })
  // Kit posts, but Mo has not yet: still not Ava's turn.
  const kit2 = sim.reply('steph-kit', ava, 'Kit again.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn', p3: 'their_turn' })
  sim.reply('p3', kit2, 'Mo again.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn', p3: 'your_turn' })
})

it('a group thread stops waiting on a partner whose branch you archived', async () => {
  const root = sim.start('a-ava', 'Who: Ava, Kit, Mo\nGroup scene.')
  const kit = sim.reply('steph-kit', root, 'Kit.')
  const mo = sim.reply('p3', kit, 'Mo.')
  const starter = await add(root, 'ava', 'steph-kit')
  await add(root, 'ava', 'p3')
  const ava = sim.reply('a-ava', mo, 'Ava answers the group.')
  await sync()
  sim.reply('steph-kit', ava, 'Kit again.')
  await sync()
  // The round waits on Mo; archiving Mo with no new post must still hand Ava the turn.
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn', p3: 'their_turn' })
  const moBranch = await fixture.env.DB.prepare("SELECT b.id FROM reply_branches b JOIN partners p ON p.id=b.partner_id WHERE b.starter_id=? AND p.blog_identifier='p3.tumblr.com'").bind(starter.id).first<{ id: string }>()
  const archived = await fixture.request(`/api/branches/${moBranch!.id}/archive`, 'POST', {})
  expect(archived.status).toBeLessThan(300)
  await sync()
  expect((await turns(starter.id))['steph-kit']).toBe('your_turn')
})

it('re-adding a partner whose branch you archived does not put them back in the group round', async () => {
  const root = sim.start('a-ava', 'Who: Ava, Kit, Mo\nGroup scene.')
  const kit = sim.reply('steph-kit', root, 'Kit.')
  const mo = sim.reply('p3', kit, 'Mo.')
  const starter = await add(root, 'ava', 'steph-kit')
  await add(root, 'ava', 'p3')
  const ava = sim.reply('a-ava', mo, 'Ava answers the group.')
  await sync()
  sim.reply('steph-kit', ava, 'Kit again.')
  const moBranch = await fixture.env.DB.prepare("SELECT b.id FROM reply_branches b JOIN partners p ON p.id=b.partner_id WHERE b.starter_id=? AND p.blog_identifier='p3.tumblr.com'").bind(starter.id).first<{ id: string }>()
  expect((await fixture.request(`/api/branches/${moBranch!.id}/archive`, 'POST', {})).status).toBeLessThan(300)
  await sync()
  expect((await turns(starter.id))['steph-kit']).toBe('your_turn')
  await add(root, 'ava', 'p3')
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn', p3: 'archived' })
})

it('adding a second partner to a group thread leaves a queued branch queued', async () => {
  const root = sim.start('a-ava', 'Who: Ava, Kit, Mo\nGroup scene.')
  const kit = sim.reply('steph-kit', root, 'Kit.')
  sim.reply('p3', kit, 'Mo.')
  const starter = await add(root, 'ava', 'steph-kit')
  await fixture.env.DB.prepare("UPDATE reply_branches SET status='queued' WHERE starter_id=?").bind(starter.id).run()
  await add(root, 'ava', 'p3')
  expect((await turns(starter.id))['steph-kit']).toBe('queued')
})

it('two partners answering the same open starter separately keep one-to-one turns', async () => {
  const root = sim.start('a-ava', 'Who: Ava\nOpen starter.')
  const p2 = sim.reply('p2-muse', root, 'P2 arrives.')
  const kit = sim.reply('steph-kit', root, 'Kit arrives.')
  const starter = await add(root, 'ava', 'p2-muse')
  await add(root, 'ava', 'steph-kit')
  sim.reply('a-ava', p2, 'Ava answers P2.')
  sim.reply('a-ava', kit, 'Ava answers Kit.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'p2-muse': 'their_turn', 'steph-kit': 'their_turn' })
})

it('a thread written on your primary blog, tracked for a muse whose blog is a sideblog, still syncs', async () => {
  const root = sim.start('steph-kit', 'Who: Kit & Ava\nScene on the main blog.')
  const starter = await add(root, 'ava')
  const mine = sim.reply('a', root, 'Ava answers from the primary blog.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
  sim.reply('steph-kit', mine, 'Kit again.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'your_turn' })
})

it('a multi-muse blog split by character tags keeps each muse’s threads apart', async () => {
  const db = fixture.env.DB
  await db.batch([
    db.prepare("DELETE FROM character_blogs WHERE id IN ('cb-ava','cb-bo')"),
    db.prepare("INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label,character_tag) VALUES ('mm-ava','a','ava','connection-a','a-ava.tumblr.com','multi','ava'),('mm-bo','a','bo','connection-a','a-ava.tumblr.com','multi','bo')"),
  ])
  const forAva = sim.start('steph-kit', 'Who: Kit & Ava\nScene one.', ['ava'])
  const forBo = sim.start('p2-muse', 'Who: Jun & Bo\nScene two.', ['bo'])
  const ava = await add(forAva, 'ava')
  const bo = await add(forBo, 'bo')
  sim.reply('a-ava', forBo, 'Bo answers from the multi-muse blog.', { tags: ['bo'] })
  await sync()
  expect(await turns(ava.id)).toEqual({ 'steph-kit': 'your_turn' })
  expect(await turns(bo.id)).toEqual({ 'p2-muse': 'their_turn' })
})

it('a thread for a character with no blog assigned is still checked by sync', async () => {
  await fixture.env.DB.prepare("INSERT INTO characters (id,workspace_id,name) VALUES ('cleo','a','Cleo')").run()
  const root = sim.start('steph-kit', 'Who: Kit & Cleo\nScene.')
  const starter = await add(root, 'cleo')
  sim.reply('a-bo', root, 'Cleo answers from a shared sideblog.')
  await sync()
  expect(await turns(starter.id)).toEqual({ 'steph-kit': 'their_turn' })
})

it('a manual scene (no Tumblr link) is never sent to Tumblr by sync', async () => {
  const response = await fixture.request('/api/starters', 'POST', { characterId: 'ava', title: 'Discord scene', partnerName: 'Steph' })
  expect(response.status).toBe(201)
  const starter = await response.json() as { id: string }
  await sync()
  expect(sim.calls.filter(call => call.includes('/blog/manual'))).toEqual([])
  const row = await fixture.env.DB.prepare('SELECT refresh_error AS error FROM reply_branches WHERE starter_id=?').bind(starter.id).first<{ error: string | null }>()
  expect(row?.error ?? null).toBeNull()
})
