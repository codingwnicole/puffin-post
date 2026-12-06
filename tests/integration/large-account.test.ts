import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { encryptToken } from '../../src/tumblr/oauth'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 60_000)
afterEach(async () => { await fixture?.dispose() })

async function seedLargeAccount() {
  const { env } = fixture
  // Fixture already seeded a.tumblr.com (character-a) and b.tumblr.com (character-b)
  // in workspace 'a'. Add c, d, e.tumblr.com on a second connection.
  const cipher = await encryptToken('tok-cde', env.TOKEN_ENCRYPTION_KEY)
  await env.DB.batch([
    env.DB.prepare('INSERT INTO tumblr_connections (id,workspace_id,token_encrypted,token_secret_encrypted,account_metadata_json) VALUES (?,?,?,?,?)').bind('conn-big', 'a', cipher, cipher, JSON.stringify({ blogs: ['c.tumblr.com', 'd.tumblr.com', 'e.tumblr.com'] })),
    ...['c', 'd', 'e'].map((b, i) =>
      env.DB.prepare('INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label) VALUES (?,?,?,?,?,?)').bind('blog-big-' + i, 'a', 'character-a', 'conn-big', b + '.tumblr.com', b)
    ),
  ])

  // Generate the high-volume fixture inside SQLite. Sending thousands of
  // individual statements through Miniflare's local D1 bridge resets its socket.
  await env.DB.prepare(`
    WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i + 1 FROM n WHERE i < 1999)
    INSERT INTO starters (id,workspace_id,character_id,title,root_post_id,root_blog_id,description,thread_root_id,thread_root_blog_id)
    SELECT 'starter-big-' || i,'a','character-a','Scene ' || i,CAST(100000 + i AS TEXT),
      CASE i % 5 WHEN 0 THEN 'a.tumblr.com' WHEN 1 THEN 'b.tumblr.com' WHEN 2 THEN 'c.tumblr.com' WHEN 3 THEN 'd.tumblr.com' ELSE 'e.tumblr.com' END,
      '',CAST(100000 + i AS TEXT),
      CASE i % 5 WHEN 0 THEN 'a.tumblr.com' WHEN 1 THEN 'b.tumblr.com' WHEN 2 THEN 'c.tumblr.com' WHEN 3 THEN 'd.tumblr.com' ELSE 'e.tumblr.com' END
    FROM n
  `).run()
  await env.DB.prepare(`
    WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i + 1 FROM n WHERE i < 1999)
    INSERT INTO reply_branches (id,workspace_id,starter_id,status,notes,last_activity_at)
    SELECT 'branch-big-' || i,'a','starter-big-' || i,'your_turn','note ' || i,
      '2026-01-' || printf('%02d', (i % 28) + 1) || 'T0' || (i % 10) || ':00:00.000Z'
    FROM n
  `).run()
  await env.DB.prepare(`
    WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i + 1 FROM n WHERE i < 2999)
    INSERT INTO activities (id,workspace_id,starter_id,reply_branch_id,type,actor,source,created_at)
    SELECT 'act-' || i,'a','starter-big-' || (i % 2000),'branch-big-' || (i % 2000),'note',
      CASE i % 5 WHEN 0 THEN 'a.tumblr.com' WHEN 1 THEN 'b.tumblr.com' WHEN 2 THEN 'c.tumblr.com' WHEN 3 THEN 'd.tumblr.com' ELSE 'e.tumblr.com' END,
      'tumblr','2026-01-' || printf('%02d', (i % 28) + 1) || 'T' || printf('%02d', i % 24) || ':00:00.000Z'
    FROM n
  `).run()
}

it('answers main list routes with bounded pages on a 2000-starter account', async () => {
  await seedLargeAccount()

  const t0 = performance.now()
  const inbox = await fixture.request('/api/inbox?limit=100')
  const t1 = performance.now()
  const inboxBody = (await inbox.json()) as any
  expect(inboxBody.branches.length).toBeLessThanOrEqual(100)
  expect(inboxBody.hasMore).toBe(true)
  console.log('inbox first page: ' + (t1 - t0).toFixed(1) + 'ms, ' + inboxBody.branches.length + ' rows')

  const t2 = performance.now()
  const page2 = await fixture.request('/api/inbox?limit=100&offset=500')
  const t3 = performance.now()
  const page2Body = (await page2.json()) as any
  expect(page2Body.branches.length).toBe(100)
  console.log('inbox offset=500: ' + (t3 - t2).toFixed(1) + 'ms')

  const t4 = performance.now()
  const planner = await fixture.request('/api/character-planner?limit=100')
  const t5 = performance.now()
  const plannerBody = (await planner.json()) as any
  expect(plannerBody.plans.length).toBeLessThanOrEqual(100)
  console.log('planner first page: ' + (t5 - t4).toFixed(1) + 'ms, ' + plannerBody.plans.length + ' rows')

  const t6 = performance.now()
  const options = await fixture.request('/api/starters/options')
  const t7 = performance.now()
  expect(options.status).toBe(200)
  console.log('starters/options: ' + (t7 - t6).toFixed(1) + 'ms')

  expect(t1 - t0).toBeLessThan(5000)
  expect(t3 - t2).toBeLessThan(5000)
  expect(t5 - t4).toBeLessThan(5000)
}, 60_000)

it('character thread counts cover every active thread, not just the first inbox page', async () => {
  const db = fixture.env.DB
  const stmts: D1PreparedStatement[] = []
  for (let i = 0; i < 230; i++) {
    const archived = i >= 220
    stmts.push(db.prepare("INSERT INTO starters (id,workspace_id,character_id,title,source,root_post_id,root_blog_id) VALUES (?,'a','character-a','T','tumblr',?,'a.tumblr.com')").bind(`cnt-${i}`, `cnt-root-${i}`))
    stmts.push(db.prepare("INSERT INTO reply_branches (id,workspace_id,starter_id,status,archived_at) VALUES (?,'a',?,?,?)").bind(`cnt-b-${i}`, `cnt-${i}`, archived ? 'archived' : i % 2 ? 'their_turn' : 'your_turn', archived ? '2026-01-01T00:00:00Z' : null))
  }
  await db.batch(stmts)
  const characters = await (await fixture.request('/api/characters')).json() as Array<{ id: string; threadCounts: { total: number; mine: number; theirs: number } }>
  const active = await db.prepare("SELECT COUNT(*) AS n FROM reply_branches b JOIN starters s ON s.id=b.starter_id WHERE s.character_id='character-a' AND b.archived_at IS NULL AND s.archived=0").first<{ n: number }>()
  const counts = characters.find(row => row.id === 'character-a')!.threadCounts
  expect(counts.total).toBe(active!.n)
  expect(counts.total).toBeGreaterThan(200)
  expect(counts.mine).toBeGreaterThanOrEqual(110)
  expect(counts.theirs).toBeGreaterThanOrEqual(110)
}, 60_000)

it('export, counts, and single-thread actions are not capped at one inbox page', async () => {
  await seedLargeAccount()
  await fixture.env.DB.prepare("UPDATE reply_branches SET last_activity_at='2020-01-01T00:00:00.000Z' WHERE id='branch-big-0'").run()
  const csv = await (await fixture.request('/api/export.csv')).text()
  expect(csv.trim().split('\r\n').length - 1).toBeGreaterThanOrEqual(2000)
  expect(((await (await fixture.request('/api/inbox?limit=10')).json()) as any).yourTurnCount).toBeGreaterThanOrEqual(2000)
  const patched = await fixture.request('/api/branches/branch-big-0', 'PATCH', { notes: 'kept' })
  expect(((await patched.json()) as any).notes).toBe('kept')
  await fixture.request('/api/branches/branch-big-0/archive', 'POST')
  const restored = await fixture.request('/api/branches/branch-big-0/restore', 'POST')
  expect(restored.status).toBe(200)
  expect(((await restored.json()) as any).status).toBe('your_turn')
}, 60_000)
