import { describe, expect, it, vi } from 'vitest'
import { readdir, readFile } from 'node:fs/promises'
import { getPlatformProxy } from 'wrangler'
import { encryptToken } from '../../src/tumblr/oauth'
import { clearOldPreviews, runRefreshBatch } from '../../src/refresh/runner'
import type { Env } from '../../src/worker'
import { sqlStatements } from './sql-statements'

const ENC_KEY = 'test-only-encryption-key-with-32-chars'

async function makeEnv(overrides: Partial<Env> = {}) {
  const originalFetch = globalThis.fetch
  const platform = await getPlatformProxy<Env>({ persist: false })
  const env = {
    ...platform.env,
    APP_ORIGIN: 'https://threadums.test',
    SESSION_SECRET: 'test-only-session-secret-with-32-characters',
    TOKEN_ENCRYPTION_KEY: ENC_KEY,
    TUMBLR_CONSUMER_KEY: 'key',
    TUMBLR_CONSUMER_SECRET: 'secret',
    PUSH_VAPID_PRIVATE_KEY: '{"key_ops":["sign"],"ext":true,"kty":"EC","x":"JXgCxPgYUtadtk0TwmuUm_qd-NxNRlQUfBl6KBSFMNU","y":"YDGIjN3al97anLp-WrLAq1s2nxOilt5Wef9QUg1l9TA","crv":"P-256","d":"0ire0gqcqi5Wt5BcHJFyF4mZhbzf5boj9qzGotSXS5k"}',
    ...overrides,
  }
  for (const file of (await readdir('src/db/migrations')).sort()) {
    const sql = await readFile(`src/db/migrations/${file}`, 'utf8')
    await env.DB.batch(sqlStatements(sql).map(s => env.DB.prepare(s)))
  }
  return { env, dispose: async () => { globalThis.fetch = originalFetch; await platform.dispose() }, originalFetch }
}

async function seedBase(db: D1Database, workspaceId: string, connId: string, blogId: string, characterId: string) {
  await db.batch([
    db.prepare('INSERT INTO users (id, email, display_name, auth_identity) VALUES (?,?,?,?)').bind('u-' + workspaceId, workspaceId + '@e.com', 'U', 'sha256:' + workspaceId),
  ])
  await db.batch([
    db.prepare('INSERT INTO workspaces (id, name, owner_user_id) VALUES (?,?,?)').bind(workspaceId, 'W', 'u-' + workspaceId),
    db.prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?,?, 'owner')").bind(workspaceId, 'u-' + workspaceId),
    db.prepare('INSERT INTO characters (id, workspace_id, name) VALUES (?,?,?)').bind(characterId, workspaceId, 'C'),
  ])
  const cipher = await encryptToken('tok', ENC_KEY)
  await db.batch([
    db.prepare('INSERT INTO tumblr_connections (id, workspace_id, token_encrypted, token_secret_encrypted, account_metadata_json) VALUES (?,?,?,?,?)').bind(connId, workspaceId, cipher, cipher, JSON.stringify({ blogs: [blogId] })),
    db.prepare('INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)').bind('cb-' + characterId + blogId, workspaceId, characterId, connId, blogId, blogId),
  ])
}

function addPartner(db: D1Database, ws: string, id: string, blog: string) {
  return db.prepare('INSERT INTO partners (id, workspace_id, blog_identifier, display_label) VALUES (?,?,?,?)').bind(id, ws, blog, blog).run()
}

function addStarter(db: D1Database, ws: string, char: string, id: string, root: string, blog: string) {
  return db.prepare('INSERT INTO starters (id, workspace_id, character_id, title, source, root_post_id, root_blog_id) VALUES (?,?,?,?,?,?,?)').bind(id, ws, char, 'S' + id, 'tumblr', root, blog).run()
}

function addBranch(db: D1Database, ws: string, starterId: string, partnerId: string, blog: string, status = 'their_turn') {
  return db.prepare('INSERT INTO reply_branches (id, workspace_id, starter_id, partner_id, latest_post_id, last_poster, last_activity_at, status) VALUES (?,?,?,?,?,?,?,?)').bind('b-' + starterId, ws, starterId, partnerId, 'post-' + blog, blog, new Date(0).toISOString(), status).run()
}

function post(id: string, blog: string, rootId: string, rootBlog: string) {
  return { id, blog_name: blog, reblog_key: 'k', state: 'published', format: 'html', timestamp: '2026-11-14T12:00:00Z', date: '2026-11-14 12:00:00 UTC', type: 'text', tags: [], reblogged_from_blog: blog, reblogged_from_root_blog: rootBlog, root_blog: rootBlog, root_id: rootId, reblogged: 0, notes_count: 1, photo_url: 'http://r.tumblr.com/' + id, url: 'http://r.tumblr.com/' + id }
}

function mockTumblr(fetchSpy: any, opts: { mentionsPerBlog?: number; notesByRoot?: Record<string, any[]>; postPreviews?: Record<string, string | null>; blogRateLimited?: string; notesError?: Record<string, string>; reblogSignals?: string[] } = {}) {
  const { mentionsPerBlog = 0, notesByRoot = {}, postPreviews = {}, blogRateLimited, notesError, reblogSignals = [] } = opts
  let notesCalls = 0
  let mentionCalls = 0
  let postCalls = 0
  let infoCalls = 0
  const pushBodies: unknown[] = []
  fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('https://fcm.googleapis.com/')) {
      pushBodies.push(init?.body)
      return new Response('ok', { status: 201 })
    }
    if (url.startsWith('https://api.tumblr.com/v2/')) {
      const path = url.replace('https://api.tumblr.com/v2', '')
      // Extract blog from path: /blog/{blogIdentifier}/...
      const blogMatch = path.match(/^\/blog\/([^/]+)/)
      const blog = blogMatch ? decodeURIComponent(blogMatch[1]) : (new URL(url).searchParams.get('blog') ?? '')
      // 429 is app-wide: any Tumblr call for a rate-limited blog answers 429.
      if (blogRateLimited && (blog === blogRateLimited || blog.startsWith(blogRateLimited + '.') || blog.startsWith(blogRateLimited + '.tumblr.com'))) {
        return new Response('rate limited', { status: 429, headers: { 'Retry-After': '600', 'content-type': 'application/json' } })
      }
      if (path.includes('/notifications')) {
        mentionCalls++
        const mentions = Array.from({ length: mentionsPerBlog }, (_, i) => ({ id: i + 1, type: 'mention', from_tumblelog_name: 'anon', timestamp: Math.floor(Date.now() / 1000) }))
        const signals = reblogSignals.map((target, i) => ({ id: 1000 + i, type: 'reblog_with_content', from_tumblelog_name: 'partner', target_post_id: target, post_id: 'new-' + target, timestamp: Math.floor(Date.now() / 1000) }))
        return new Response(JSON.stringify({ response: { notifications: [...mentions, ...signals] } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (path.includes('/notes')) {
        notesCalls++
        const idParam = new URL(url).searchParams.get('id') || ''
        if (notesError && notesError[idParam]) throw new Error(notesError[idParam])
        const notes = (notesByRoot[idParam] || []).map((n: any) => ({ type: 'reblog', blog_name: n.blog, post_id: n.id, reblog_parent_blog_name: n.parentBlog, timestamp: Math.floor(Date.now() / 1000) }))
        return new Response(JSON.stringify({ response: { notes } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (path.includes('/posts?id=')) {
        postCalls++
        const postId = new URL(url).searchParams.get('id') || ''
        const preview = postId in postPreviews ? postPreviews[postId] : null
        const raw: any = post(postId, 'partner', 'root', 'main')
        // A post fetched from /blog/X/posts was written by X.
        raw.blog_name = decodeURIComponent(/\/blog\/([^/]+)\//.exec(path)?.[1] ?? 'partner').replace(/\.tumblr\.com$/, '')
        raw.id_string = postId
        if (preview) raw.content = [{ text: preview }]
        return new Response(JSON.stringify({ response: { posts: [raw] } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (path.includes('/info')) {
        infoCalls++
        return new Response(JSON.stringify({ response: { user: { blogs: [{ name: 'main' }] } } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({ response: { posts: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 200 })
  })
  return { notesCalls: () => notesCalls, mentionCalls: () => mentionCalls, postCalls: () => postCalls, infoCalls: () => infoCalls, pushBodies }
}

describe('tracking refresh runner', () => {
  it('still refreshes a character’s threads when its first blog is disconnected or backing off', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w-lead'
    await seedBase(db, ws, 'conn-live', 'side.tumblr.com', 'c-lead')
    // The character's lowest-id blog sits on a disconnected Tumblr account; only the sideblog can refresh.
    await db.prepare("INSERT INTO tumblr_connections (id, workspace_id, token_encrypted, token_secret_encrypted, account_metadata_json, status) VALUES ('conn-old',?,'','','{}','disconnected')").bind(ws).run()
    await db.prepare("INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES ('cb-0-old',?,'c-lead','conn-old','main.tumblr.com','main')").bind(ws).run()
    await addStarter(db, ws, 'c-lead', 's-lead', 'root-lead', 'main.tumblr.com')
    await addPartner(db, ws, 'p-lead', 'partner.tumblr.com')
    await addBranch(db, ws, 's-lead', 'p-lead', 'partner.tumblr.com')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, {})
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    expect(mock.notesCalls()).toBe(1)
    expect((await db.prepare("SELECT last_refresh_at AS t FROM reply_branches WHERE id='b-s-lead'").first<{ t: string | null }>())?.t).not.toBeNull()
    fetchSpy.mockRestore()
    await dispose()
  })

  it('sends exactly one summary push per workspace when many mentions arrive, and stays under 50 subrequests', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w1'
    await seedBase(db, ws, 'conn1', 'main.tumblr.com', 'c1')
    for (let i = 1; i <= 5; i++) {
      addStarter(db, ws, 'c1', 's' + i, 'root' + i, 'main.tumblr.com')
      addPartner(db, ws, 'p' + i, 'partner' + i + '.tumblr.com')
      addBranch(db, ws, 's' + i, 'p' + i, 'partner' + i + '.tumblr.com')
    }
    await db.prepare('INSERT INTO push_subscriptions (id, workspace_id, user_id, endpoint) VALUES (?,?,?,?)').bind('sub1', ws, 'u-' + ws, 'https://fcm.googleapis.com/fcm/send/1').run()
    await db.prepare('INSERT INTO push_subscriptions (id, workspace_id, user_id, endpoint) VALUES (?,?,?,?)').bind('sub2', ws, 'u-' + ws, 'https://fcm.googleapis.com/fcm/send/2').run()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, { mentionsPerBlog: 5, notesByRoot: { root1: [{ id: 'np1', blog: 'partner1', parentBlog: 'main' }] } })
    const result = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    expect(result.refreshed).toBeGreaterThanOrEqual(1)
    // Reply and activity alerts are separate so each can respect its own
    // notification preference; each enabled category reaches both devices.
    expect(mock.pushBodies.length).toBe(4)
    // Pushes carry no body (push services reject unencrypted payloads).
    expect(mock.pushBodies.every(body => body === undefined)).toBe(true)
    const dueFetches = 2 + 2
    const dueD1 = 1 + 2
    const total = result.fetchesUsed! + dueFetches + dueD1
    expect(total).toBeLessThanOrEqual(50)
    console.log('TEST: worst-case total subrequests =', total, '(fetchesUsed=' + result.fetchesUsed + ')')
    fetchSpy.mockRestore()
    await dispose()
  })

  it('fetches each starter notes once per run across sideblogs, and mentions once per blog', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w2'
    await seedBase(db, ws, 'conn2', 'main.tumblr.com', 'c2')
    for (const blog of ['side1.tumblr.com', 'side2.tumblr.com']) {
      await db.prepare('INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)').bind('cb-c2-' + blog, ws, 'c2', 'conn2', blog, blog).run()
    }
    for (let i = 1; i <= 6; i++) {
      addStarter(db, ws, 'c2', 's' + i, 'root' + i, 'main.tumblr.com')
      addPartner(db, ws, 'p' + i, 'partner' + i + '.tumblr.com')
      addBranch(db, ws, 's' + i, 'p' + i, 'partner' + i + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, {})
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    expect(mock.notesCalls()).toBe(6)
    expect(mock.mentionCalls()).toBe(3)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('refreshes both workspaces across runs with neither starving the other', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    for (const [ws, conn, blog, char] of [['wa', 'connA', 'blogA.tumblr.com', 'ca'], ['wb', 'connB', 'blogB.tumblr.com', 'cb']] as const) {
      await seedBase(db, ws, conn, blog, char)
      addStarter(db, ws, char, 's-' + ws, 'root-' + ws, blog)
      addPartner(db, ws, 'pp-' + ws, 'partner-' + ws + '.tumblr.com')
      addBranch(db, ws, 's-' + ws, 'pp-' + ws, 'partner-' + ws + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {})
    const first = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 1)
    const second = await runRefreshBatch(env, new Date('2026-11-15T12:30:00Z'), 1)
    expect(first.selected).toBe(1)
    expect(second.selected).toBe(1)
    expect(first.refreshed + second.refreshed).toBe(2)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('two strangers tracking the same blog and thread: syncing one never touches the other', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    await seedBase(db, 'wa', 'connA', 'shared.tumblr.com', 'ca')
    await seedBase(db, 'wz', 'connZ', 'shared.tumblr.com', 'cz')
    for (const [ws, char] of [['wa', 'ca'], ['wz', 'cz']] as const) {
      await addStarter(db, ws, char, 's-' + ws, 'root-shared', 'shared.tumblr.com')
      await addPartner(db, ws, 'p-' + ws, 'partner.tumblr.com')
      await addBranch(db, ws, 's-' + ws, 'p-' + ws, 'partner.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {})
    const first = new Date('2026-11-15T12:00:00Z'), second = new Date('2026-11-15T12:30:00Z')
    const stamp = async (ws: string) => (await db.prepare('SELECT last_refresh_at AS at FROM reply_branches WHERE workspace_id=?').bind(ws).first<{ at: string | null }>())?.at ?? null
    await runRefreshBatch(env, first, 1)
    const after1 = [await stamp('wa'), await stamp('wz')]
    expect(after1.filter(Boolean)).toEqual([first.toISOString()])
    await runRefreshBatch(env, second, 1)
    const after2 = [await stamp('wa'), await stamp('wz')]
    // The second run served the other stranger only; the first stranger's row was not rewritten.
    expect(after2.sort()).toEqual([first.toISOString(), second.toISOString()])
    expect((await db.prepare("SELECT COUNT(*) AS n FROM reply_branches").first<{ n: number }>())?.n).toBe(2)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('fairness: every blog in a big workspace gets its turn while a small workspace is served every run', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    await seedBase(db, 'wb', 'connB', 'blogB.tumblr.com', 'cb')
    for (let i = 1; i < 3; i++) {
      await db.prepare("INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)")
        .bind('cb-b' + i, 'wb', 'cb', 'connB', 'blogB-' + i + '.tumblr.com', 'blogB-' + i + '.tumblr.com').run()
    }
    await seedBase(db, 'ws1', 'connS1', 'blogS1.tumblr.com', 'cs1')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {})
    const tried = new Set<string>()
    for (let run = 0; run < 3; run++) {
      await runRefreshBatch(env, new Date(Date.UTC(2026, 10, 15, 12, run * 30)), 2)
      const rows = await db.prepare("SELECT character_blog_id AS id, last_attempt_at AS at FROM refresh_cursors WHERE workspace_id='wb'").all<{ id: string; at: string }>()
      for (const row of rows.results) tried.add(row.id)
      const small = await db.prepare("SELECT last_attempt_at AS at FROM refresh_cursors WHERE workspace_id='ws1'").first<{ at: string }>()
      expect(small?.at).toBe(new Date(Date.UTC(2026, 10, 15, 12, run * 30)).toISOString())
    }
    expect(tried.size).toBe(3)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('fairness: a workspace with 50 due blogs cannot starve two 1-blog workspaces (budget 5, first run)', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    // big workspace: 50 due blogs on one connection; small1/small2: 1 each.
    await seedBase(db, 'wb', 'connB', 'blogB.tumblr.com', 'cb')
    for (let i = 1; i < 50; i++) {
      await db.prepare("INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)")
        .bind('cb-b' + i, 'wb', 'cb', 'connB', 'blogB-' + i + '.tumblr.com', 'blogB-' + i + '.tumblr.com').run()
    }
    await seedBase(db, 'ws1', 'connS1', 'blogS1.tumblr.com', 'cs1')
    await seedBase(db, 'ws2', 'connS2', 'blogS2.tumblr.com', 'cs2')
    for (const [ws, char, blog] of [['wb', 'cb', 'blogB.tumblr.com'], ['ws1', 'cs1', 'blogS1.tumblr.com'], ['ws2', 'cs2', 'blogS2.tumblr.com']] as const) {
      addStarter(db, ws, char, 's-' + ws, 'root-' + ws, blog)
      addPartner(db, ws, 'pp-' + ws, 'partner-' + ws + '.tumblr.com')
      addBranch(db, ws, 's-' + ws, 'pp-' + ws, 'partner-' + ws + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {})
    const run = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 5)
    // Round-robin: both 1-blog workspaces land in the first round, so their
    // single branch is stamped even though the big workspace has 50 due blogs.
    const stamped = async (ws: string) => (await db.prepare('SELECT last_refresh_at FROM reply_branches WHERE workspace_id=?').bind(ws).first())?.last_refresh_at as string | null
    expect(await stamped('ws1')).toBeTruthy()
    expect(await stamped('ws2')).toBeTruthy()
    expect(await stamped('wb')).toBeTruthy()
    expect(run.refreshed).toBeGreaterThanOrEqual(3)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('uses only the characters own blogs for their_turn on a shared blog', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w4'
    await seedBase(db, ws, 'conn4', 'shared.tumblr.com', 'c1')
    await db.prepare('INSERT INTO characters (id, workspace_id, name) VALUES (?,?,?)').bind('c2', ws, 'C2').run()
    const cipher2 = await encryptToken('tok2', ENC_KEY)
    await db.prepare('INSERT INTO tumblr_connections (id, workspace_id, token_encrypted, token_secret_encrypted, account_metadata_json) VALUES (?,?,?,?,?)').bind('conn4b', ws, cipher2, cipher2, JSON.stringify({ blogs: ['shared.tumblr.com'] })).run()
    await db.prepare('INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)').bind('cb-c2', ws, 'c2', 'conn4b', 'shared.tumblr.com', 'shared.tumblr.com').run()
    addStarter(db, ws, 'c1', 's1', 'root1', 'shared.tumblr.com')
    addStarter(db, ws, 'c2', 's2', 'root2', 'shared.tumblr.com')
    addPartner(db, ws, 'p1', 'shared.tumblr.com')
    addBranch(db, ws, 's1', 'p1', 'shared.tumblr.com')
    addBranch(db, ws, 's2', 'p1', 'shared.tumblr.com')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, { notesByRoot: { root1: [{ id: 'np1', blog: 'shared', parentBlog: 'shared' }], root2: [{ id: 'np2', blog: 'shared', parentBlog: 'shared' }] } })
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    const s1 = (await db.prepare('SELECT status FROM reply_branches WHERE starter_id = ?').bind('s1').first()) as any
    const s2 = (await db.prepare('SELECT status FROM reply_branches WHERE starter_id = ?').bind('s2').first()) as any
    expect(s1?.status).toBe('your_turn')
    expect(s2?.status).toBe('your_turn')
    fetchSpy.mockRestore()
    await dispose()
  })

  it('stops mid-way on budget: next run resumes at skipped starters, no refresh_error on postponed branches', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w5'
    await seedBase(db, ws, 'conn5', 'main.tumblr.com', 'c5')
    for (let i = 1; i <= 6; i++) {
      addStarter(db, ws, 'c5', 's' + i, 'root' + i, 'main.tumblr.com')
      addPartner(db, ws, 'p' + i, 'partner' + i + '.tumblr.com')
      addBranch(db, ws, 's' + i, 'p' + i, 'partner' + i + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, {})
    const first = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100, { fetchBudget: 6 })
    const firstNotes = mock.notesCalls()
    expect(firstNotes).toBeGreaterThan(0)
    expect(firstNotes).toBeLessThan(6)
    expect(first.failed).toBe(0)
    const err1 = (await db.prepare('SELECT COUNT(*) AS count FROM reply_branches WHERE refresh_error IS NOT NULL').first()) as any
    expect(err1?.count).toBe(0)
    const second = await runRefreshBatch(env, new Date('2026-11-15T12:30:00Z'), 100, { fetchBudget: 6 })
    const totalNotes = mock.notesCalls()
    expect(totalNotes).toBe(6)
    const err2 = (await db.prepare('SELECT COUNT(*) AS count FROM reply_branches WHERE refresh_error IS NOT NULL').first()) as any
    expect(err2?.count).toBe(0)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('stores the latest reply text per branch, keeping a sideblog branch separate', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w6'
    await seedBase(db, ws, 'conn6', 'main.tumblr.com', 'c6')
    await db.prepare('INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)').bind('cb-c6-side', ws, 'c6', 'conn6', 'side.tumblr.com', 'side.tumblr.com').run()
    // Starter 1: main-blog reply. Starter 2: sideblog reply — must keep its own excerpt.
    addStarter(db, ws, 'c6', 's1', 'root1', 'main.tumblr.com')
    addStarter(db, ws, 'c6', 's2', 'root2', 'side.tumblr.com')
    addPartner(db, ws, 'p1', 'main.tumblr.com')
    addPartner(db, ws, 'p2', 'side.tumblr.com')
    addBranch(db, ws, 's1', 'p1', 'main.tumblr.com')
    addBranch(db, ws, 's2', 'p2', 'side.tumblr.com')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, {
      notesByRoot: { root1: [{ id: 'reply-main', blog: 'main', parentBlog: 'main' }], root2: [{ id: 'reply-side', blog: 'side', parentBlog: 'side' }] },
      postPreviews: { 'reply-main': 'Main blog reply body.', 'reply-side': 'Sideblog reply body.' },
    })
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    const s1 = (await db.prepare('SELECT latest_reply_excerpt FROM reply_branches WHERE starter_id = ?').bind('s1').first()) as any
    const s2 = (await db.prepare('SELECT latest_reply_excerpt, latest_post_id FROM reply_branches WHERE starter_id = ?').bind('s2').first()) as any
    expect(s1?.latest_reply_excerpt).toBe('Main blog reply body.')
    expect(s2?.latest_reply_excerpt).toBe('Sideblog reply body.')
    expect(s2?.latest_post_id).toBe('reply-side')
    // Each distinct reply fetched once; the two branches never share an excerpt.
    expect(mock.postCalls()).toBe(2)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('re-reads previews from two days old, drops a deleted post’s text, and clears what was not re-read in three days', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB, now = new Date('2026-12-10T12:00:00Z')
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
    await seedBase(db, 'w', 'conn', 'main.tumblr.com', 'c')
    const seed = async (id: string, readAt: string | null, excerpt: string | null = 'Old text.') => {
      await addStarter(db, 'w', 'c', id, 'root-' + id, 'main.tumblr.com')
      await addPartner(db, 'w', 'p-' + id, id + '.tumblr.com')
      await addBranch(db, 'w', id, 'p-' + id, id + '.tumblr.com')
      await db.prepare('UPDATE reply_branches SET latest_reply_excerpt=?,latest_reply_read_at=? WHERE starter_id=?').bind(excerpt, readAt, id).run()
    }
    await seed('fresh', hoursAgo(47)); await seed('due', hoursAgo(49)); await seed('cleared', null, null)
    await seed('textless', hoursAgo(200), null); await seed('gone', hoursAgo(49)); await seed('outage', hoursAgo(49))
    await seed('archived', hoursAgo(49)); await db.prepare("UPDATE starters SET archived=1 WHERE id='archived'").run()
    const rows = async () => Object.fromEntries((await db.prepare('SELECT starter_id AS id, latest_reply_excerpt AS text, latest_reply_read_at AS readAt FROM reply_branches').all<{ id: string; text: string | null; readAt: string | null }>()).results.map(row => [row.id, [row.text, row.readAt]]))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, { postPreviews: { 'post-due.tumblr.com': 'New text.', 'post-cleared.tumblr.com': 'Back again.' } })
    const answer = fetchSpy.getMockImplementation()!
    fetchSpy.mockImplementation(async (input, init) => {
      if (String(input).includes('id=post-gone')) return new Response('', { status: 404 })
      if (String(input).includes('id=post-outage')) return new Response('', { status: 503 })
      return answer(input, init)
    })
    await runRefreshBatch(env, now, 100, { fetchBudget: 60 })
    expect(await rows()).toEqual({
      fresh: ['Old text.', hoursAgo(47)], due: ['New text.', now.toISOString()], cleared: ['Back again.', now.toISOString()],
      textless: [null, hoursAgo(200)], gone: [null, now.toISOString()], outage: ['Old text.', hoursAgo(49)], archived: ['Old text.', hoursAgo(49)],
    })
    expect(mock.postCalls()).toBe(2)
    fetchSpy.mockRestore()
    await clearOldPreviews(db, new Date(now.getTime() + 23 * 3_600_000))
    const after = await rows()
    expect(after.outage).toEqual([null, null]); expect(after.archived).toEqual([null, null]); expect(after.due[0]).toBe('New text.')
    await dispose()
  })

  it('trims a long reply to 500 chars on a word boundary', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w7'
    await seedBase(db, ws, 'conn7', 'main.tumblr.com', 'c7')
    addStarter(db, ws, 'c7', 's1', 'root1', 'main.tumblr.com')
    addPartner(db, ws, 'p1', 'main.tumblr.com')
    addBranch(db, ws, 's1', 'p1', 'main.tumblr.com')
    const longReply = 'word '.repeat(120).trim() // 600 chars, spaces every 5
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, { notesByRoot: { root1: [{ id: 'r1', blog: 'main', parentBlog: 'main' }] }, postPreviews: { r1: longReply } })
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    const row = (await db.prepare('SELECT latest_reply_excerpt FROM reply_branches WHERE starter_id = ?').bind('s1').first()) as any
    const excerpt = row?.latest_reply_excerpt as string
    expect(excerpt.length).toBeLessThanOrEqual(500)
    expect(excerpt).not.toMatch(/\s$/)
    expect(longReply.startsWith(excerpt)).toBe(true)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('T9a capacity: 40 one-thread blogs, fetchBudget 30 — refreshes more than the old cap and stays under 30 fetches / 800 D1', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w8'
    // 40 separate blogs (one connection, one character per blog) each with a single
    // starter + branch. With D1 off the fetch budget, the fetch budget (30) is
    // what bounds the run, not the old shared 30 cap that D1 also ate.
    const cipher = await encryptToken('tok', ENC_KEY)
    await db.batch([
      db.prepare('INSERT INTO users (id, email, display_name, auth_identity) VALUES (?,?,?,?)').bind('u-w8', 'w8@e.com', 'U', 'sha256:w8'),
    ])
    await db.batch([
      db.prepare('INSERT INTO workspaces (id, name, owner_user_id) VALUES (?,?,?)').bind('w8', 'W', 'u-w8'),
      db.prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?,?, 'owner')").bind('w8', 'u-w8'),
    ])
    await db.batch(Array.from({ length: 40 }, (_, index) => {
      const i = index + 1
      return db.prepare('INSERT INTO characters (id, workspace_id, name) VALUES (?,?,?)').bind('c8-' + i, 'w8', 'C' + i)
    }))
    await db.batch([
      db.prepare('INSERT INTO tumblr_connections (id, workspace_id, token_encrypted, token_secret_encrypted, account_metadata_json) VALUES (?,?,?,?,?)').bind('conn8', 'w8', cipher, cipher, JSON.stringify({ blogs: ['main8.tumblr.com'] })),
    ])
    await db.batch(Array.from({ length: 40 }, (_, index) => {
      const i = index + 1
      const blog = 'blog' + i + '.tumblr.com'
      return db.prepare('INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES (?,?,?,?,?,?)').bind('cb-c8-' + i, 'w8', 'c8-' + i, 'conn8', blog, blog)
    }))
    const starters: D1PreparedStatement[] = [], partners: D1PreparedStatement[] = [], branches: D1PreparedStatement[] = []
    for (let i = 1; i <= 40; i++) {
      starters.push(db.prepare('INSERT INTO starters (id, workspace_id, character_id, title, source, root_post_id, root_blog_id) VALUES (?,?,?,?,?,?,?)').bind('s8-' + i, 'w8', 'c8-' + i, 'S' + i, 'tumblr', 'root8-' + i, 'blog' + i + '.tumblr.com'))
      partners.push(db.prepare('INSERT INTO partners (id, workspace_id, blog_identifier, display_label) VALUES (?,?,?,?)').bind('p8-' + i, 'w8', 'partner' + i + '.tumblr.com', 'partner' + i + '.tumblr.com'))
      branches.push(db.prepare('INSERT INTO reply_branches (id, workspace_id, starter_id, partner_id, latest_post_id, last_poster, last_activity_at, status) VALUES (?,?,?,?,?,?,?,?)').bind('b8-' + i, 'w8', 's8-' + i, 'p8-' + i, 'post-' + i, 'partner' + i, new Date(0).toISOString(), 'their_turn'))
    }
    await db.batch(starters)
    await db.batch(partners)
    await db.batch(branches)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {})
    const result = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100, { fetchBudget: 30 })
    // Each target = 1 mentions + 1 notes = 2 fetches. 30-fetch budget / 2 = 15
    // targets max, but the run stops a bit early for headroom. It must refresh
    // MORE than the old accounting (D1 eating the shared 30 cap) allowed.
    expect(result.refreshed).toBeGreaterThan(10)
    // No run exceeds 30 fetches or 800 D1 calls.
    expect(result.fetchesUsed!).toBeLessThanOrEqual(30)
    expect(result.d1Used!).toBeLessThanOrEqual(800)
    expect(result.failed).toBe(0)
    fetchSpy.mockRestore()
    await dispose()
  }, 30_000)

  it('T9a backoff: a failing blog waits 30 then 60 minutes before retrying, other workspaces are unaffected, one success clears it', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    // Two workspaces: wfa (the failing blog) and wfb (an unaffected blog).
    await seedBase(db, 'wfa', 'connFa', 'blogFa.tumblr.com', 'cfa')
    await seedBase(db, 'wfb', 'connFb', 'blogFb.tumblr.com', 'cfb')
    addStarter(db, 'wfa', 'cfa', 'sfa', 'rootfa', 'blogFa.tumblr.com')
    addPartner(db, 'wfa', 'pfa', 'partnerFa.tumblr.com')
    addBranch(db, 'wfa', 'sfa', 'pfa', 'partnerFa.tumblr.com')
    addStarter(db, 'wfb', 'cfb', 'sfb', 'rootfb', 'blogFb.tumblr.com')
    addPartner(db, 'wfb', 'pfb', 'partnerFb.tumblr.com')
    addBranch(db, 'wfb', 'sfb', 'pfb', 'partnerFb.tumblr.com')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    // blogFa's token is rejected (401 on notes): a blog-level failure. blogFb is fine.
    const mock = mockTumblr(fetchSpy, { notesError: { rootfa: 'Tumblr refresh failed (401)' } })
    // Run 1: blogFa fails (failure_count 1, backoff 30 min), blogFb succeeds.
    const r1 = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100)
    expect(r1.failed).toBe(1)
    expect(r1.refreshed).toBe(1)
    // Run 2 at 12:10: blogFa still in backoff (next_retry_at 12:30) -> skipped,
    // blogFb refreshes again.
    const r2 = await runRefreshBatch(env, new Date('2026-11-15T12:10:00Z'), 100)
    expect(r2.refreshed).toBe(1) // blogFb
    const faCursor = (await db.prepare("SELECT failure_count, next_retry_at FROM refresh_cursors WHERE workspace_id='wfa'").first()) as any
    // blogFa was attempted once (run 1); run 2 skipped it, so failure_count is still 1.
    expect(faCursor?.failure_count).toBe(1)
    // next_retry_at is in the future relative to 12:10.
    expect(Date.parse(faCursor?.next_retry_at as string) > Date.parse('2026-11-15T12:10:00Z')).toBe(true)
    // Run 3 at 12:40 (past the 30-min backoff): blogFa fails again (failure_count 2).
    const r3 = await runRefreshBatch(env, new Date('2026-11-15T12:40:00Z'), 100)
    expect(r3.failed).toBe(1)
    // Second failure doubles the wait to 60 min (next try 13:40): a run at 13:00 skips blogFa.
    const r3b = await runRefreshBatch(env, new Date('2026-11-15T13:00:00Z'), 100)
    expect(r3b.failed).toBe(0)
    expect(((await db.prepare("SELECT failure_count FROM refresh_cursors WHERE workspace_id='wfa'").first()) as any)?.failure_count).toBe(2)
    // Now stop failing: run at 13:45 (past the retry time) — blogFa succeeds and clears.
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://fcm.googleapis.com/')) return new Response('ok', { status: 201 })
      if (url.startsWith('https://api.tumblr.com/v2/')) {
        const path = url.replace('https://api.tumblr.com/v2', '')
        if (path.includes('/notifications')) return new Response(JSON.stringify({ response: { notifications: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
        if (path.includes('/notes')) return new Response(JSON.stringify({ response: { notes: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
        return new Response(JSON.stringify({ response: { posts: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('{}', { status: 200 })
    })
    const r4 = await runRefreshBatch(env, new Date('2026-11-15T13:45:00Z'), 100)
    expect(r4.failed).toBe(0)
    const cleared = (await db.prepare("SELECT failure_count, next_retry_at FROM refresh_cursors WHERE workspace_id='wfa'").first()) as any
    expect(cleared?.failure_count).toBe(0)
    expect(cleared?.next_retry_at).toBeNull()
    fetchSpy.mockRestore()
    await dispose()
  })

  it('T9a 429: a rate-limited blog stops the run, records rate_limited, and the next run returns early until Retry-After', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    const ws = 'w9'
    await seedBase(db, ws, 'conn9', 'main9.tumblr.com', 'c9')
    for (let i = 1; i <= 4; i++) {
      addStarter(db, ws, 'c9', 's9' + i, 'root9' + i, 'main9.tumblr.com')
      addPartner(db, ws, 'p9' + i, 'partner9' + i + '.tumblr.com')
      addBranch(db, ws, 's9' + i, 'p9' + i, 'partner9' + i + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    // main9 is rate-limited: 429 with Retry-After: 600 (10 min).
    const mock = mockTumblr(fetchSpy, { blogRateLimited: 'main9' })
    const runId = 'test-429-run'
    const result = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100, { runId })
    // The 429 is not a failure: failed=0, rateLimited=true.
    expect(result.rateLimited).toBe(true)
    expect(result.failed).toBe(0)
    // rate_limited is recorded on the refresh_runs row.
    const runRow = (await db.prepare('SELECT rate_limited FROM refresh_runs WHERE id=?').bind(runId).first()) as any
    expect(runRow?.rate_limited).toBe(1)
    // rate_limited_until is set on the scheduler row (~10 min out).
    const sched = (await db.prepare('SELECT rate_limited_until FROM refresh_scheduler_state WHERE id=1').first()) as any
    expect(sched?.rate_limited_until).toBeTruthy()
    expect(Date.parse(sched!.rate_limited_until as string) > Date.parse('2026-11-15T12:00:00Z')).toBe(true)
    // A run before the Retry-After window returns early.
    const early = await runRefreshBatch(env, new Date('2026-11-15T12:05:00Z'), 100, { runId: 'test-429-early' })
    expect(early.selected).toBe(0)
    expect(early.refreshed).toBe(0)
    expect(early.rateLimited).toBe(true)
    // A run after the window proceeds normally (no more 429 — swap the mock).
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://fcm.googleapis.com/')) return new Response('ok', { status: 201 })
      if (url.startsWith('https://api.tumblr.com/v2/')) {
        const path = url.replace('https://api.tumblr.com/v2', '')
        if (path.includes('/notifications')) return new Response(JSON.stringify({ response: { notifications: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
        if (path.includes('/notes')) return new Response(JSON.stringify({ response: { notes: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
        return new Response(JSON.stringify({ response: { posts: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('{}', { status: 200 })
    })
    const late = await runRefreshBatch(env, new Date('2026-11-15T12:15:00Z'), 100, { runId: 'test-429-late' })
    expect(late.rateLimited).toBe(false)
    expect(late.refreshed).toBeGreaterThanOrEqual(1)
    fetchSpy.mockRestore()
    await dispose()
  })
})

describe('multi-blog sync cost and reply signals', () => {
  it('main blog + 2 sideblogs and a 3-muse shared blog: each thread and each feed is read once per run', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    await seedBase(db, 'wm', 'connM', 'main.tumblr.com', 'cm')
    await db.prepare("UPDATE tumblr_connections SET account_metadata_json=? WHERE id='connM'").bind(JSON.stringify({ blogs: ['main.tumblr.com', 'side1.tumblr.com', 'side2.tumblr.com', 'shared.tumblr.com'] })).run()
    for (const side of ['side1', 'side2']) await db.prepare("INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label) VALUES (?,?,?,?,?,?)").bind('cb-cm-' + side, 'wm', 'cm', 'connM', side + '.tumblr.com', side).run()
    for (let i = 1; i <= 5; i++) { await addStarter(db, 'wm', 'cm', 'sm' + i, 'rm' + i, i % 2 ? 'main.tumblr.com' : 'side1.tumblr.com'); await addPartner(db, 'wm', 'pm' + i, 'pal' + i + '.tumblr.com'); await addBranch(db, 'wm', 'sm' + i, 'pm' + i, 'pal' + i + '.tumblr.com') }
    for (const muse of ['m1', 'm2', 'm3']) {
      await db.prepare('INSERT INTO characters (id, workspace_id, name) VALUES (?,?,?)').bind(muse, 'wm', muse).run()
      await db.prepare("INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label,character_tag) VALUES (?,?,?,?,?,?,?)").bind('cb-' + muse, 'wm', muse, 'connM', 'shared.tumblr.com', 'shared', muse).run()
      await addStarter(db, 'wm', muse, 'st' + muse, 'rt' + muse, 'shared.tumblr.com'); await addPartner(db, 'wm', 'pt' + muse, 'friend' + muse + '.tumblr.com'); await addBranch(db, 'wm', 'st' + muse, 'pt' + muse, 'friend' + muse + '.tumblr.com')
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const mock = mockTumblr(fetchSpy, {})
    const result = await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100, { fetchBudget: 200 })
    expect(result.failed).toBe(0)
    expect(mock.notesCalls()).toBe(8) // 5 threads of the 3-blog character + 1 per muse
    expect(mock.mentionCalls()).toBe(4) // main, side1, side2, shared (read once for 3 muses)
    fetchSpy.mockRestore()
    await dispose()
  })

  it('threads with a fresh reply on Tumblr are checked first, even when the budget covers only a few', async () => {
    const { env, dispose } = await makeEnv()
    const db = env.DB
    await seedBase(db, 'ws', 'connS', 'main.tumblr.com', 'cs')
    for (let i = 1; i <= 40; i++) { await addStarter(db, 'ws', 'cs', 'ss' + i, 'rs' + i, 'main.tumblr.com'); await addPartner(db, 'ws', 'ps' + i, 'pal' + i + '.tumblr.com'); await addBranch(db, 'ws', 'ss' + i, 'ps' + i, 'pal' + i + '.tumblr.com') }
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mockTumblr(fetchSpy, {
      reblogSignals: ['rs17', 'rs33'],
      notesByRoot: { rs17: [{ blog: 'pal17', id: 'x17', parentBlog: 'main' }], rs33: [{ blog: 'pal33', id: 'x33', parentBlog: 'main' }] },
    })
    await runRefreshBatch(env, new Date('2026-11-15T12:00:00Z'), 100, { fetchBudget: 8 })
    const rows = await db.prepare("SELECT id, status FROM reply_branches WHERE id IN ('b-ss17','b-ss33')").all<{ id: string; status: string }>()
    expect(rows.results.map(row => row.status)).toEqual(['your_turn', 'your_turn'])
    fetchSpy.mockRestore()
    await dispose()
  })
})
