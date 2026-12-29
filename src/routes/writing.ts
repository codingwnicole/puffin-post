import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'
import { listInboxBranches, updateReplyBranch } from '../db/repositories/branches'
import { isGone } from '../summaries/chain'
import { threadClient } from '../summaries/runner'
import { obeyTumblrPause } from './summaries'

const draftSchema = z.object({ text: z.string().max(100_000), baseSavedAt: z.iso.datetime().nullable() })

/** The writing page: one thread's reply draft, and the post it answers. */
export function writingRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  const load = async (c: Context<{ Bindings: Env }>) => {
    const scope = await requireWorkspace(c)
    const id = c.req.param('branchId')!
    const row = await scope.db.prepare('SELECT draft_text AS text, draft_saved_at AS savedAt FROM reply_branches WHERE workspace_id=? AND id=?')
      .bind(scope.workspaceId, id).first<{ text: string; savedAt: string | null }>()
    if (!row) throw new Error('Branch not found')
    return { scope, id, row }
  }
  app.get('/:branchId/writing', async c => {
    const { scope, id, row } = await load(c)
    const [branch] = await listInboxBranches({ ...scope, branchId: id, includeArchived: true })
    return c.json({ branch, draft: row.text ? row : null })
  })
  app.put('/:branchId/draft', async c => {
    const { db, workspaceId } = await requireWorkspace(c)
    const id = c.req.param('branchId')
    const { text, baseSavedAt } = draftSchema.parse(await c.req.json())
    // Always later than the save it replaces, so two saves in one millisecond can't share a version.
    const now = new Date(Math.max(Date.now(), baseSavedAt ? Date.parse(baseSavedAt) + 1 : 0)).toISOString()
    const savedAt = text ? now : null
    // One conditional write, so two devices cannot both win.
    const saved = await db.prepare(`UPDATE reply_branches SET draft_text=?, draft_saved_at=?,
      draft_started_at=CASE WHEN ?='' THEN NULL WHEN draft_text='' THEN ? ELSE draft_started_at END
      WHERE workspace_id=? AND id=? AND draft_saved_at IS ? RETURNING id`)
      .bind(text, savedAt, text, now, workspaceId, id, baseSavedAt).first()
    if (saved) return c.json({ saved: true, savedAt })
    const { row } = await load(c)
    return c.json({ saved: false, text: row.text, savedAt: row.savedAt })
  })
  // Their reply in full. Read live and never saved.
  app.get('/:branchId/latest-post', async c => {
    const { db, workspaceId } = await requireWorkspace(c)
    const thread = await db.prepare(`SELECT s.source, s.character_id AS characterId, b.latest_post_id AS latestPostId, b.last_poster AS latestBlog,
        COALESCE(s.thread_root_id, s.root_post_id) AS rootPostId, COALESCE(s.thread_root_blog_id, s.root_blog_id) AS rootBlog
      FROM reply_branches b JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id WHERE b.workspace_id=? AND b.id=?`)
      .bind(workspaceId, c.req.param('branchId')).first<{ source: string; characterId: string; latestPostId: string | null; latestBlog: string | null; rootPostId: string; rootBlog: string }>()
    if (!thread) throw new Error('Branch not found')
    if (thread.source !== 'tumblr' || thread.rootBlog === 'manual') throw new HTTPException(409, { message: 'This thread was added by hand, so there is no post to read.' })
    const gate = await checkRateLimit(db, `latest-post:${workspaceId}`, 120, 60 * 60_000)
    if (!gate.allowed) throw new HTTPException(429, { message: `You have read a lot of replies this hour. Try again in ${Math.ceil(gate.retryAfterSeconds / 60)} minutes.` })
    await obeyTumblrPause(db)
    const client = await threadClient(c.env, workspaceId, thread.characterId, undefined, 200_000)
    if (!client) throw new HTTPException(409, { message: 'Connect Tumblr again to read their reply here.' })
    const replied = Boolean(thread.latestPostId && thread.latestBlog)
    const postId = replied ? thread.latestPostId! : thread.rootPostId
    try {
      const post = await client.getPost(replied ? thread.latestBlog! : thread.rootBlog, postId)
      return c.json({ blog: post.blogIdentifier, text: post.chain!.at(-1)!.text,
        url: post.postUrl ?? `https://www.tumblr.com/${post.blogIdentifier.replace(/\.tumblr\.com$/, '')}/${post.id}`, isOpener: postId === thread.rootPostId })
    } catch (error) {
      if (isGone(error)) throw new HTTPException(404, { message: 'That post is gone from Tumblr.' })
      throw error
    }
  })
  app.post('/:branchId/replied', async c => {
    const scope = await requireWorkspace(c)
    return c.json(await updateReplyBranch(scope, c.req.param('branchId'), { status: 'their_turn' }))
  })
  return app
}
