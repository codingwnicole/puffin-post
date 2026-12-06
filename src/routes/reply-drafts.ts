import { Hono } from 'hono'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { createReplyDraft, updateReplyDraft, listReplyDrafts, convertReplyDraft, deleteReplyDraft, getReplyDraft } from '../db/repositories/reply-drafts'
import { conversionSchema, draftPatchSchema, draftSchema } from './tracking-validation'
import { resolveTumblrPostLink } from '../tumblr/post-link'

export function replyDraftRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  app.get('/', async c => {
    const scope = await requireWorkspace(c)
    const state = z.enum(['open','converted','archived']).optional().parse(c.req.query('state'))
    const overdue = z.enum(['true','false']).optional().parse(c.req.query('overdue'))
    return c.json(await listReplyDrafts(scope,state,overdue === 'true'))
  })
  app.post('/', async c => {
    const scope = await requireWorkspace(c)
    return c.json(await createReplyDraft(scope,draftSchema.parse(await c.req.json())),201)
  })
  app.patch('/:draftId', async c => {
    const scope = await requireWorkspace(c)
    return c.json(await updateReplyDraft(scope,c.req.param('draftId'),draftPatchSchema.parse(await c.req.json())))
  })
  app.delete('/:draftId', async c => {
    const scope=await requireWorkspace(c)
    await deleteReplyDraft(scope,c.req.param('draftId'))
    return c.body(null,204)
  })
  app.post('/:draftId/convert', async c => {
    const scope = await requireWorkspace(c)
    const input = conversionSchema.parse(await c.req.json())
    const draftId = c.req.param('draftId')
    // A converted draft returns its saved result; looking the link up again (a network call for
    // short and custom-domain links) could only fail a retry that needs nothing from Tumblr.
    const converted = (await getReplyDraft(scope, draftId)).state === 'converted'
    const placeholder = { blogIdentifier:'manual', postId:crypto.randomUUID() }
    const post = input.starter.postUrl && !converted ? await resolveTumblrPostLink(input.starter.postUrl, { consumerKey:c.env.TUMBLR_CONSUMER_KEY }).catch(async error => {
      // A second request racing the first can fail its lookup after the first saved the conversion.
      if ((await getReplyDraft(scope, draftId)).state === 'converted') return placeholder
      throw error
    }) : placeholder
    return c.json(await convertReplyDraft(scope,draftId,{ ...input, starter:{ ...input.starter, rootBlogId:post.blogIdentifier, rootPostId:post.postId } }))
  })
  return app
}
