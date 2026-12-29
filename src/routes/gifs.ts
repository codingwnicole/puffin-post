import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'
import { validatedRasterType } from '../storage/icons'

export interface Gif { id: string; tags: string[]; sourceUrl: string | null; bytes: number; createdAt: string }
export const MAX_GIF_BYTES = 10 * 1024 * 1024
export const GIFS_PER_ACCOUNT = 150

const tagsSchema = z.array(z.string().trim().toLowerCase().min(1).max(40)).transform(tags => [...new Set(tags)]).pipe(z.array(z.string()).max(12))
const sourceSchema = z.url({ protocol: /^https?$/ }).max(2000).nullable()

const COLUMNS = 'id,tags_json AS tagsJson,source_url AS sourceUrl,bytes,created_at AS createdAt,object_key AS objectKey'
type Row = Omit<Gif, 'tags'> & { tagsJson: string; objectKey: string }
const toGif = ({ id, tagsJson, sourceUrl, bytes, createdAt }: Row): Gif => ({ id, tags: JSON.parse(tagsJson), sourceUrl, bytes, createdAt })

/** The signed-in writer's scope, once the character in the path is known to be theirs. */
async function shelf(c: Context<{ Bindings: Env }>) {
  const scope = await requireWorkspace(c), characterId = c.req.param('id')!
  if (!await scope.db.prepare('SELECT 1 FROM characters WHERE workspace_id=? AND id=?').bind(scope.workspaceId, characterId).first()) throw new HTTPException(404, { message: 'Character not found' })
  return { ...scope, characterId }
}

async function findGif(c: Context<{ Bindings: Env }>) {
  const s = await shelf(c)
  const row = await s.db.prepare(`SELECT ${COLUMNS} FROM character_gifs WHERE workspace_id=? AND character_id=? AND id=?`).bind(s.workspaceId, s.characterId, c.req.param('gifId')!).first<Row>()
  if (!row) throw new HTTPException(404, { message: 'GIF not found' })
  return { ...s, row }
}

/** A character's private gif shelf. Nothing here is ever public. */
export function gifRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  app.get('/:id/gifs', async c => {
    const s = await shelf(c)
    const rows = await s.db.prepare(`SELECT ${COLUMNS} FROM character_gifs WHERE workspace_id=? AND character_id=? ORDER BY created_at DESC, rowid DESC`).bind(s.workspaceId, s.characterId).all<Row>()
    return c.json(rows.results.map(toGif))
  })
  app.post('/:id/gifs', async c => {
    const s = await shelf(c)
    if (!(await checkRateLimit(s.db, `gifs:${s.workspaceId}`, 200, 60 * 60_000)).allowed) throw new HTTPException(429, { message: 'Too many uploads. Wait an hour and try again.' })
    const form = await c.req.formData(), file = form.get('file')
    if (!(file instanceof File)) throw new HTTPException(400, { message: 'Choose a GIF file' })
    if (!file.size || file.size > MAX_GIF_BYTES) throw new HTTPException(413, { message: 'GIFs can be up to 10 MB' })
    if (await validatedRasterType(file).catch(() => null) !== 'image/gif') throw new HTTPException(415, { message: 'Use a GIF image' })
    const tags = tagsSchema.parse(JSON.parse(String(form.get('tags') ?? '[]')))
    const sourceUrl = sourceSchema.parse(form.get('sourceUrl') || null)
    const id = crypto.randomUUID(), createdAt = new Date().toISOString()
    const objectKey = `characters/${s.workspaceId}/${s.characterId}/gifs/${id}`
    await c.env.ICONS.put(objectKey, new Uint8Array(await file.arrayBuffer()), { httpMetadata: { contentType: 'image/gif' } })
    let inserted = 0
    try {
      // Counted in the same statement as the write, so two uploads at once cannot both take the last place.
      inserted = (await s.db.prepare(`INSERT INTO character_gifs (workspace_id,id,character_id,object_key,bytes,tags_json,source_url,created_at)
        SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM character_gifs WHERE workspace_id=?) < ?`)
        .bind(s.workspaceId, id, s.characterId, objectKey, file.size, JSON.stringify(tags), sourceUrl, createdAt, s.workspaceId, GIFS_PER_ACCOUNT).run()).meta.changes
    } finally { if (!inserted) await c.env.ICONS.delete(objectKey) }
    if (!inserted) throw new HTTPException(409, { message: `Your shelves hold ${GIFS_PER_ACCOUNT} gifs. Remove one to add another.` })
    return c.json({ id, tags, sourceUrl, bytes: file.size, createdAt } satisfies Gif, 201)
  })
  app.patch('/:id/gifs/:gifId', async c => {
    const s = await findGif(c)
    const body = z.object({ tags: tagsSchema.optional(), sourceUrl: sourceSchema.optional() }).parse(await c.req.json())
    const gif = toGif(s.row)
    if (body.tags) gif.tags = body.tags
    if (body.sourceUrl !== undefined) gif.sourceUrl = body.sourceUrl
    await s.db.prepare('UPDATE character_gifs SET tags_json=?,source_url=? WHERE workspace_id=? AND id=?').bind(JSON.stringify(gif.tags), gif.sourceUrl, s.workspaceId, gif.id).run()
    return c.json(gif)
  })
  app.delete('/:id/gifs/:gifId', async c => {
    const s = await findGif(c)
    await s.db.prepare('DELETE FROM character_gifs WHERE workspace_id=? AND id=?').bind(s.workspaceId, s.row.id).run()
    c.executionCtx.waitUntil(c.env.ICONS.delete(s.row.objectKey).catch(() => undefined))
    return c.body(null, 204)
  })
  app.get('/:id/gifs/:gifId/file', async c => {
    const s = await findGif(c)
    const object = await c.env.ICONS.get(s.row.objectKey)
    if (!object) throw new HTTPException(404, { message: 'GIF not found' })
    const headers: Record<string, string> = { 'content-type': 'image/gif', 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' }
    if (c.req.query('download') === '1') headers['content-disposition'] = `attachment; filename="gif-${s.row.id.slice(0, 8)}.gif"`
    return new Response(object.body, { headers })
  })
  return app
}
