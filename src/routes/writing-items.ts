// Writing tools' per-writer lists: favourites, recent history and the writer's own names/prompts.
// Rows belong to one user in one workspace; nothing here is ever shown to anyone else or used as a default.
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'

const LISTS = ['favorite', 'history', 'custom'] as const
const TOOLS = ['name', 'prompt'] as const
const LIMITS = { favorite: 500, history: 30, custom: 1000 } as const
const tag = z.string().trim().min(1).max(60)

const namePayload = z.object({
  text: z.string().trim().min(1).max(200),
  part: z.enum(['first', 'last', 'full']).optional(),
  origin: tag.optional(),
  gender: tag.nullable().optional(),
  eras: z.array(tag).max(8).optional(),
  themes: z.array(tag).max(12).optional(),
  meaning: z.string().trim().max(200).nullable().optional(),
}).strict()
const promptPayload = z.object({
  text: z.string().trim().min(1).max(1000),
  category: tag.optional(),
  tone: z.array(tag).max(8).optional(),
  genre: z.array(tag).max(16).optional(),
  characterCount: z.enum(['1', '2', '3+']).optional(),
  rating: z.enum(['general', 'mature']).optional(),
  contentWarnings: z.array(tag).max(12).optional(),
  credit: z.string().trim().max(300).optional(),
}).strict()
const itemSchema = z.discriminatedUnion('tool', [
  z.object({ list: z.enum(LISTS), tool: z.literal('name'), key: z.string().trim().min(1).max(200).optional(), payload: namePayload }).strict(),
  z.object({ list: z.enum(LISTS), tool: z.literal('prompt'), key: z.string().trim().min(1).max(200).optional(), payload: promptPayload }).strict(),
])
type Item = z.infer<typeof itemSchema>
type Row = { id: string; list: string; tool: string; key: string; payload: string; createdAt: string }
const itemOf = (row: Row) => ({ id: row.id, list: row.list, tool: row.tool, key: row.key, payload: JSON.parse(row.payload), createdAt: row.createdAt })
const SELECT = 'SELECT id,list,tool,item_key AS key,payload,created_at AS createdAt FROM writing_tool_items WHERE workspace_id=? AND user_id=?'

export function writingItemRoutes() {
  const app = new Hono<{ Bindings: Env }>()

  app.get('/', async c => {
    const scope = await requireWorkspace(c)
    const tool = z.enum(TOOLS).parse(c.req.query('tool'))
    const rows = await scope.db.prepare(`${SELECT} AND tool=? ORDER BY created_at DESC`).bind(scope.workspaceId, scope.userId, tool).all<Row>()
    return c.json(rows.results.map(itemOf))
  })

  // Everything the writer has, in the shape /import takes back.
  app.get('/export', async c => {
    const scope = await requireWorkspace(c)
    const rows = await scope.db.prepare(`${SELECT} ORDER BY tool,list,created_at`).bind(scope.workspaceId, scope.userId).all<Row>()
    c.header('content-disposition', 'attachment; filename="rp-thread-buddy-writing-items.json"')
    return c.json({ dataset: 'rp-thread-buddy-writing-items', version: 1, items: rows.results.map(row => ({ list: row.list, tool: row.tool, key: row.key, payload: JSON.parse(row.payload) })) })
  })

  app.post('/', async c => {
    const scope = await requireWorkspace(c)
    const gate = await checkRateLimit(scope.db, `writing-items:${scope.workspaceId}:${scope.userId}`, 3000, 24 * 60 * 60_000)
    if (!gate.allowed) throw new HTTPException(429, { message: 'Too many saves today. Try again tomorrow.' })
    const item = itemSchema.parse(await c.req.json())
    const saved = await save(scope, [item])
    return c.json(saved[0], 201)
  })

  app.post('/import', async c => {
    const scope = await requireWorkspace(c)
    const gate = await checkRateLimit(scope.db, `writing-items-import:${scope.workspaceId}:${scope.userId}`, 20, 24 * 60 * 60_000)
    if (!gate.allowed) throw new HTTPException(429, { message: 'Too many imports today. Try again tomorrow.' })
    const body = z.object({ items: z.array(z.unknown()).max(LIMITS.custom) }).parse(await c.req.json())
    // History is a record of this device's draws, not something to restore; skip it and anything malformed.
    const items = body.items.flatMap(raw => { const parsed = itemSchema.safeParse(raw); return parsed.success && parsed.data.list !== 'history' ? [parsed.data] : [] })
    const saved = await save(scope, items, true)
    return c.json({ imported: saved.length, skipped: body.items.length - saved.length })
  })

  app.delete('/:id', async c => {
    const scope = await requireWorkspace(c)
    const result = await scope.db.prepare('DELETE FROM writing_tool_items WHERE workspace_id=? AND user_id=? AND id=?').bind(scope.workspaceId, scope.userId, c.req.param('id')).run()
    if (!result.meta.changes) throw new HTTPException(404, { message: 'Item not found' })
    return c.body(null, 204)
  })

  return app
}

async function save(scope: Awaited<ReturnType<typeof requireWorkspace>>, items: Item[], keepExisting = false) {
  const now = new Date().toISOString()
  const counts = new Map<string, number>()
  for (const { tool, list } of LISTS.flatMap(list => TOOLS.map(tool => ({ tool, list })))) {
    if (list === 'history') continue
    const row = await scope.db.prepare('SELECT COUNT(*) AS n FROM writing_tool_items WHERE workspace_id=? AND user_id=? AND tool=? AND list=?').bind(scope.workspaceId, scope.userId, tool, list).first<{ n: number }>()
    counts.set(`${tool}:${list}`, row?.n ?? 0)
  }
  const saved = []
  for (const item of items) {
    const slot = `${item.tool}:${item.list}`
    if (item.list !== 'history' && (counts.get(slot) ?? 0) >= LIMITS[item.list]) throw new HTTPException(409, { message: `You can keep up to ${LIMITS[item.list]} of these. Remove some first.` })
    const key = item.key ?? (item.list === 'custom' ? crypto.randomUUID() : item.payload.text)
    const id = crypto.randomUUID()
    // Saving the same favourite twice is a no-op; a repeated history entry moves to the top.
    const row = await scope.db.prepare(
      `INSERT INTO writing_tool_items (id,workspace_id,user_id,list,tool,item_key,payload,created_at) VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT (workspace_id,user_id,list,tool,item_key) DO UPDATE SET ${keepExisting ? 'item_key=item_key' : 'payload=excluded.payload,created_at=excluded.created_at'}
       RETURNING id,list,tool,item_key AS key,payload,created_at AS createdAt`
    ).bind(id, scope.workspaceId, scope.userId, item.list, item.tool, key, JSON.stringify(item.payload), now).first<Row>()
    if (row?.id === id) counts.set(slot, (counts.get(slot) ?? 0) + 1)
    if (row) saved.push(itemOf(row))
  }
  // Keep only the newest history entries per tool.
  for (const tool of TOOLS) if (items.some(item => item.list === 'history' && item.tool === tool)) await scope.db.prepare(
    `DELETE FROM writing_tool_items WHERE workspace_id=? AND user_id=? AND tool=? AND list='history' AND id NOT IN
     (SELECT id FROM writing_tool_items WHERE workspace_id=? AND user_id=? AND tool=? AND list='history' ORDER BY created_at DESC LIMIT ?)`
  ).bind(scope.workspaceId, scope.userId, tool, scope.workspaceId, scope.userId, tool, LIMITS.history).run()
  return saved
}
