import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'
import { listInboxBranches } from '../db/repositories/branches'
import { runSummaries, threadClient } from '../summaries/runner'
import { readChain } from '../summaries/chain'
import { buildRecap } from '../summaries/recap'
import { TumblrRateLimitedError } from '../tumblr/client'
import { PREVIEWS_PER_REQUEST, PREVIEW_BLOG_SQL, PREVIEW_DUE_SQL, PREVIEW_POST_SQL, PREVIEW_READS_PER_DAY, PREVIEW_READS_PER_HOUR, rereadPreviews, type DuePreview } from '../tumblr/previews'

const editSchema = z.object({ card: z.string().trim().max(300), body: z.string().trim().max(5000) }).refine(value => value.card || value.body)

/** The same pause the refresh and the summaries obey. */
async function obeyTumblrPause(db: D1Database) {
  const hold = await db.prepare('SELECT rate_limited_until AS until FROM refresh_scheduler_state WHERE id=1').first<{ until: string | null }>()
  const wait = hold?.until ? Date.parse(hold.until) - Date.now() : 0
  if (wait > 0) throw new TumblrRateLimitedError(Math.ceil(wait / 1000))
}

/**
 * A thread whose posts are about to be read from Tumblr: refuses one added by hand, counts the read against the
 * account, obeys the pause and needs a working connection. `blog` and `postId` are the newest post we know of.
 */
export async function readableThread(env: Env, workspaceId: string, branchId: string,
  say: { byHand: string; key: string; perHour: number; tooMany: string; disconnected: string }, postTextLimit?: number) {
  const thread = await env.DB.prepare(`SELECT s.source, s.character_id AS characterId, b.latest_post_id AS latestPostId, b.last_poster AS latestBlog,
      COALESCE(s.thread_root_id, s.root_post_id) AS rootPostId, COALESCE(s.thread_root_blog_id, s.root_blog_id) AS rootBlog
    FROM reply_branches b JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id WHERE b.workspace_id=? AND b.id=?`)
    .bind(workspaceId, branchId).first<{ source: string; characterId: string; latestPostId: string | null; latestBlog: string | null; rootPostId: string; rootBlog: string }>()
  if (!thread) throw new Error('Branch not found')
  if (thread.source !== 'tumblr' || thread.rootBlog === 'manual') throw new HTTPException(409, { message: say.byHand })
  const gate = await checkRateLimit(env.DB, `${say.key}:${workspaceId}`, say.perHour, 60 * 60_000)
  if (!gate.allowed) throw new HTTPException(429, { message: `${say.tooMany} Try again in ${Math.ceil(gate.retryAfterSeconds / 60)} minutes.` })
  await obeyTumblrPause(env.DB)
  const client = await threadClient(env, workspaceId, thread.characterId, undefined, postTextLimit)
  if (!client) throw new HTTPException(409, { message: say.disconnected })
  const replied = thread.latestPostId && thread.latestBlog
  return { client, rootBlog: thread.rootBlog, rootPostId: thread.rootPostId,
    blog: replied ? thread.latestBlog! : thread.rootBlog, postId: replied ? thread.latestPostId! : thread.rootPostId }
}

/** "Story so far" for one thread. Every reply is the updated inbox row. */
export function summaryRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  const load = async (c: Context<{ Bindings: Env }>) => {
    const scope = await requireWorkspace(c)
    const read = async () => (await listInboxBranches({ ...scope, branchId: c.req.param('branchId')!, includeArchived: true }))[0]
    const branch = await read()
    if (!branch) throw new Error('Branch not found')
    return { scope, branch, read }
  }
  // Pages that show previews ask for the ones marked previewDue. Asking for others reads nothing.
  app.post('/previews', async c => {
    const { db, workspaceId } = await requireWorkspace(c)
    const { ids } = z.object({ ids: z.array(z.string().max(100)).min(1).max(PREVIEWS_PER_REQUEST) }).parse(await c.req.json())
    const due = (await db.prepare(`SELECT b.id, ${PREVIEW_POST_SQL} AS postId, ${PREVIEW_BLOG_SQL} AS blog, s.character_id AS characterId
      FROM reply_branches b JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id
      WHERE b.workspace_id=? AND s.source='tumblr' AND b.id IN (SELECT value FROM json_each(?)) AND ${PREVIEW_DUE_SQL}`)
      .bind(workspaceId, JSON.stringify(ids)).all<DuePreview & { characterId: string }>()).results
    const client = due.length ? await threadClient(c.env, workspaceId, due[0].characterId) : null
    if (!client) return c.json({ previews: {} })
    await obeyTumblrPause(db)
    // The first limit keeps one account from using up everyone's share.
    for (const [key, limit, hours] of [[workspaceId, PREVIEW_READS_PER_HOUR / 2, 1], ['site-hour', PREVIEW_READS_PER_HOUR, 1], ['site-day', PREVIEW_READS_PER_DAY, 24]] as const)
      if (!(await checkRateLimit(db, `previews:${key}`, limit, hours * 3_600_000, due.length)).allowed) throw new HTTPException(429, { message: 'Previews are taking a break. They will be back later.' })
    return c.json({ previews: await rereadPreviews(db, workspaceId, client, due) })
  })
  // The recap without AI. Read live and never saved; opening a thread's details asks for it.
  app.get('/:branchId/recap', async c => {
    const { workspaceId } = await requireWorkspace(c)
    const { client, ...target } = await readableThread(c.env, workspaceId, c.req.param('branchId'), {
      byHand: 'This thread was added by hand, so there are no posts to quote.', key: 'recap', perHour: 60,
      tooMany: 'You have opened a lot of recaps this hour.', disconnected: 'Connect Tumblr again to see quotes from this thread.' })
    return c.json(buildRecap(await readChain(client, { ...target, covered: null, maxFetches: 6 })))
  })
  // Saving locks it: automatic updates skip any row with edited_at. The writer has seen the thread, so their words count as covering it.
  app.put('/:branchId/summary', async c => {
    const { scope, branch, read } = await load(c)
    const { card, body } = editSchema.parse(await c.req.json())
    const at = new Date().toISOString()
    await scope.db.prepare(`INSERT INTO thread_summaries (workspace_id,reply_branch_id,card,body,last_post_id,last_post_at,edited_at,updated_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (workspace_id,reply_branch_id) DO UPDATE SET card=excluded.card, body=excluded.body, last_post_id=excluded.last_post_id, last_post_at=excluded.last_post_at,
        edited_at=excluded.edited_at, updated_at=excluded.updated_at, off=0, attempts=0, next_attempt_at=NULL, last_error=NULL`)
      .bind(scope.workspaceId, branch.id, card, body, branch.latestPostId, branch.lastActivityAt, at, at).run()
    return c.json(await read())
  })
  // Removing also keeps it off for this thread, or the next check would write it again.
  app.delete('/:branchId/summary', async c => {
    const { scope, branch, read } = await load(c)
    await scope.db.prepare(`INSERT INTO thread_summaries (workspace_id,reply_branch_id,off) VALUES (?,?,1)
      ON CONFLICT (workspace_id,reply_branch_id) DO UPDATE SET off=1, card='', body='', last_post_id=NULL, last_post_at=NULL, post_count=0, gaps=0, method=NULL, edited_at=NULL, attempts=0, next_attempt_at=NULL, last_error=NULL`)
      .bind(scope.workspaceId, branch.id).run()
    return c.json(await read())
  })
  // Write it now. fresh: from the first post; otherwise carry on from the text that is there, the writer's own included.
  app.post('/:branchId/summary', async c => {
    const { scope, branch, read } = await load(c)
    const { fresh } = z.object({ fresh: z.boolean() }).parse(await c.req.json())
    if (!c.env.AI || !branch.summariesOn) throw new HTTPException(409, { message: 'Automatic summaries are off for this thread. You can turn them on in Settings.' })
    const gate = await checkRateLimit(scope.db, `summary:${scope.workspaceId}`, 10, 60 * 60_000)
    if (!gate.allowed) throw new HTTPException(429, { message: `You can ask for 10 summaries an hour. Try again in ${Math.ceil(gate.retryAfterSeconds / 60)} minutes.` })
    await scope.db.prepare(`UPDATE thread_summaries SET off=0, edited_at=NULL, attempts=0, next_attempt_at=NULL, last_error=NULL, last_post_id=CASE WHEN ? THEN NULL ELSE last_post_id END WHERE workspace_id=? AND reply_branch_id=?`)
      .bind(fresh ? 1 : 0, scope.workspaceId, branch.id).run()
    const { written } = await runSummaries(c.env, new Date(), { workspaceId: scope.workspaceId, branchId: branch.id })
    if (!written) throw new HTTPException(503, { message: "The summary couldn't be written just now. We will try again in the background, and the rest of the thread is unaffected." })
    return c.json(await read())
  })
  return app
}
