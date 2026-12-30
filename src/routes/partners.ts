import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { canonicalBlogIdentifier } from '../tumblr/normalize'
import { listInboxBranches } from '../db/repositories/branches'
import type { WorkspaceScope } from '../db/client'

const sameAsSchema = z.object({ sameAs: z.string().min(1).max(100).nullable() }).strict()

/** The id of the person a partner blog belongs to (same_as, or itself). 404 outside this workspace. */
async function mainOf(scope: WorkspaceScope, id: string) {
  const row = await scope.db.prepare('SELECT COALESCE(same_as,id) AS main FROM partners WHERE workspace_id=? AND id=?').bind(scope.workspaceId, id).first<{ main: string }>()
  if (!row) throw new HTTPException(404, { message: 'Partner not found' })
  return row.main
}

async function partnerPage(scope: WorkspaceScope, id: string) {
  const main = await mainOf(scope, id)
  const blogs = (await scope.db.prepare('SELECT id,blog_identifier AS blogIdentifier,display_label AS displayLabel FROM partners WHERE workspace_id=? AND COALESCE(same_as,id)=? ORDER BY id<>?, display_label')
    .bind(scope.workspaceId, main, main).all<{ id: string; blogIdentifier: string; displayLabel: string }>()).results
  // ponytail: one unpaged list; page it if anyone passes 1000 threads with one partner.
  const threads = await listInboxBranches({ ...scope, partnerId: main, includeArchived: true, limit: 1000 })
  const plots = (await scope.db.prepare(`SELECT id,title,notes FROM reply_drafts WHERE workspace_id=?1 AND state='open' AND purpose='plotting'
    AND partner_id IN (SELECT id FROM partners WHERE workspace_id=?1 AND COALESCE(same_as,id)=?2) ORDER BY created_at DESC`)
    .bind(scope.workspaceId, main).all<{ id: string; title: string; notes: string }>()).results
  return { id: main, displayLabel: blogs[0].displayLabel, blogs, threads, plots }
}
export function partnerRoutes() { const app=new Hono<{Bindings:Env}>(); app.get('/',async c=>{const s=await requireWorkspace(c);return c.json((await s.db.prepare('SELECT id,blog_identifier AS blogIdentifier,display_label AS displayLabel,same_as AS sameAs FROM partners WHERE workspace_id=? ORDER BY display_label').bind(s.workspaceId).all()).results)}); app.post('/',async c=>{const s=await requireWorkspace(c),x=await c.req.json<{blogIdentifier?:string;displayLabel?:string}>();if(!x.blogIdentifier||!x.displayLabel?.trim())throw new HTTPException(400,{message:'Partner blog and label are required'});const id=crypto.randomUUID();try{await s.db.prepare('INSERT INTO partners (id,workspace_id,blog_identifier,display_label) VALUES (?,?,?,?)').bind(id,s.workspaceId,canonicalBlogIdentifier(x.blogIdentifier),x.displayLabel.trim()).run()}catch{throw new HTTPException(409,{message:'Partner blog already exists'})}return c.json({id,blogIdentifier:canonicalBlogIdentifier(x.blogIdentifier),displayLabel:x.displayLabel.trim()},201)})
  app.get('/:id', async c => c.json(await partnerPage(await requireWorkspace(c), c.req.param('id'))))
  // same_as always points at a main partner, so there are no chains or loops to walk.
  app.patch('/:id', async c => {
    const scope = await requireWorkspace(c), id = c.req.param('id')
    const { sameAs } = sameAsSchema.parse(await c.req.json())
    await mainOf(scope, id)
    if (sameAs === null) await scope.db.prepare('UPDATE partners SET same_as=NULL WHERE workspace_id=? AND id=?').bind(scope.workspaceId, id).run()
    else {
      await mainOf(scope, sameAs)
      // Check and update in one statement, so two opposite joins at once cannot make a loop.
      const joined = await scope.db.prepare(`UPDATE partners SET same_as=(SELECT COALESCE(same_as,id) FROM partners WHERE workspace_id=?1 AND id=?2)
        WHERE workspace_id=?1 AND (id=?3 OR same_as=?3) AND (SELECT COALESCE(same_as,id) FROM partners WHERE workspace_id=?1 AND id=?2)<>?3`)
        .bind(scope.workspaceId, sameAs, id).run()
      if (!joined.meta.changes) throw new HTTPException(400, { message: 'Those are already the same person' })
    }
    return c.json(await partnerPage(scope, id))
  })
  return app }
