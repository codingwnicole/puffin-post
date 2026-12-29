import { Hono, type Context } from 'hono'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { listInboxBranches, updateReplyBranch } from '../db/repositories/branches'

const draftSchema = z.object({ text: z.string().max(100_000), baseSavedAt: z.iso.datetime().nullable() })

/** The writing page: one thread's reply draft. */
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
  app.post('/:branchId/replied', async c => {
    const scope = await requireWorkspace(c)
    return c.json(await updateReplyBranch(scope, c.req.param('branchId'), { status: 'their_turn' }))
  })
  return app
}
