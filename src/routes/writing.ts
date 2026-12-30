import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { listInboxBranches, updateReplyBranch } from '../db/repositories/branches'
import { countWords } from '../shared/writing-sprints'
import type { ThreadPost } from '../shared/keepsake'
import { isGone, readChain } from '../summaries/chain'
import { TumblrRateLimitedError } from '../tumblr/client'
import { metadataForWorkspace } from './activity-requirements'
import { readableThread } from './summaries'

const tumblrUrl = (blog: string, id: string) => `https://www.tumblr.com/${blog.replace(/\.tumblr\.com$/, '')}/${id}`

// Why a post named by the thread couldn't be read, in words the writer can act on.
const unreadable = (disconnected: string) => (error: unknown): never => {
  // Tumblr no longer accepts the saved token: only connecting again fixes it.
  if ((error as { status?: number }).status === 401) throw new HTTPException(409, { message: disconnected })
  if (isGone(error)) throw new HTTPException(404, { message: 'That post is gone from Tumblr.' })
  if (error instanceof TumblrRateLimitedError) throw error
  throw new HTTPException(502, { message: "Tumblr didn't answer. Try again in a minute." })
}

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
    // A draft typed over after the partner answered a counted one is a new reply, so it gets a new start and counts on its own.
    // ponytail: a thread added by hand has no activity date, so typing over its draft is still the same one; emptying the box starts another.
    const saved = await db.prepare(`UPDATE reply_branches SET draft_text=?, draft_saved_at=?,
      draft_started_at=CASE WHEN ?='' THEN NULL WHEN draft_text='' THEN ?
        WHEN draft_text<>? AND status='your_turn' AND EXISTS (SELECT 1 FROM reply_words w WHERE w.workspace_id=reply_branches.workspace_id
          AND w.reply_branch_id=reply_branches.id AND w.draft_started_at=reply_branches.draft_started_at AND reply_branches.last_activity_at>w.written_at) THEN ?
        ELSE draft_started_at END
      WHERE workspace_id=? AND id=? AND draft_saved_at IS ? RETURNING id`)
      .bind(text, savedAt, text, now, text, now, workspaceId, id, baseSavedAt).first()
    if (saved) return c.json({ saved: true, savedAt })
    const { row } = await load(c)
    return c.json({ saved: false, text: row.text, savedAt: row.savedAt })
  })
  // Their reply in full. Read live and never saved.
  app.get('/:branchId/latest-post', async c => {
    const { db, workspaceId } = await requireWorkspace(c)
    const disconnected = 'Connect Tumblr again to read their reply here.'
    const { client, blog, postId, rootPostId } = await readableThread(c.env, workspaceId, c.req.param('branchId'), {
      byHand: 'This thread was added by hand, so there is no post to read.', key: 'latest-post', perHour: 120,
      tooMany: 'You have read a lot of replies this hour.', disconnected }, 200_000)
    const post = await client.getPost(blog, postId).catch(unreadable(disconnected))
    // The newest known post can be the writer's own; show the last one somebody else wrote, if the chain has one.
    const own = (await metadataForWorkspace(db, workspaceId)).identifiers
    const entry = [...post.chain!].reverse().find(item => !item.blog || !own.has(item.blog)) ?? post.chain!.at(-1)!
    // A deleted blog keeps its words but has no name or post of its own, so the link stays on the post that was read.
    const url = entry.blog && entry.postId && entry.postId !== post.id ? tumblrUrl(entry.blog, entry.postId) : post.postUrl ?? tumblrUrl(post.blogIdentifier, post.id)
    return c.json({ blog: entry.blog ?? 'Deleted blog', text: entry.text, url, isOpener: entry.postId === rootPostId })
  })
  // The whole thread, both writers. Read live and never saved.
  app.get('/:branchId/thread', async c => {
    const scope = await requireWorkspace(c)
    const id = c.req.param('branchId')
    const disconnected = 'Connect Tumblr again to read this thread.'
    const { client, ...target } = await readableThread(c.env, scope.workspaceId, id, {
      byHand: 'This thread was added by hand, so there are no posts to read.', key: 'thread', perHour: 20,
      tooMany: 'You have read a lot of threads this hour.', disconnected }, 200_000)
    const chain = await readChain(client, { ...target, covered: null, maxFetches: 20, keepEmpty: true }).catch(unreadable(disconnected))
    // Connections don't record who made them, so in a shared workspace a partner's own blog could pass as the
    // writer's. Nothing counts as theirs there, which leaves out the download rather than risk a partner's words in it.
    const shared = await scope.db.prepare('SELECT 1 FROM memberships WHERE workspace_id=? LIMIT 1 OFFSET 1').bind(scope.workspaceId).first()
    const own = shared ? new Set<string>() : (await metadataForWorkspace(scope.db, scope.workspaceId)).identifiers
    const [branch] = await listInboxBranches({ ...scope, branchId: id, includeArchived: true })
    const posts: ThreadPost[] = chain.posts.map(entry => {
      const mine = Boolean(entry.blog && own.has(entry.blog))
      return { blog: entry.blog, text: entry.text, url: entry.blog && entry.postId ? tumblrUrl(entry.blog, entry.postId) : null, mine,
        ...(entry.gapBefore ? { gapBefore: true } : {}), ...(mine && entry.own !== undefined ? { own: entry.own } : {}) }
    })
    return c.json({ title: branch.title, characterName: branch.characterName, posts, gaps: chain.gaps })
  })
  app.post('/:branchId/replied', async c => {
    const scope = await requireWorkspace(c)
    const id = c.req.param('branchId')
    const branch = await updateReplyBranch(scope, id, { status: 'their_turn' })
    // Count the draft toward writing goals: once per draft. Marking it again replaces the number but keeps its first date.
    const draft = await scope.db.prepare("SELECT draft_text AS text, draft_started_at AS startedAt FROM reply_branches WHERE workspace_id=? AND id=? AND draft_text<>''")
      .bind(scope.workspaceId, id).first<{ text: string; startedAt: string }>()
    if (draft) await scope.db.prepare(`INSERT INTO reply_words (workspace_id,user_id,reply_branch_id,draft_started_at,words,written_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT DO UPDATE SET words=excluded.words`)
      .bind(scope.workspaceId, scope.userId, id, draft.startedAt, countWords(draft.text), new Date().toISOString()).run()
    return c.json(branch)
  })
  return app
}
