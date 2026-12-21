import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'

const WINDOWS = ['day', 'week', 'month'] as const
type Window = (typeof WINDOWS)[number]

const goalSchema = z.object({
  targetWords: z.number().int().min(1).max(1_000_000),
  window: z.enum(WINDOWS),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
}).superRefine((value, context) => {
  if (Date.parse(value.endsAt) <= Date.parse(value.startsAt)) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'The goal must end after it starts' })
  }
})

type GoalRow = {
  id: string; targetWords: number; window: Window; startsAt: string; endsAt: string
  active: number; createdAt: string; updatedAt: string
}

function goalOf(row: GoalRow) {
  return {
    id: row.id, targetWords: row.targetWords, window: row.window,
    startsAt: row.startsAt, endsAt: row.endsAt, active: Boolean(row.active),
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  }
}

export function goalRoutes() {
  const app = new Hono<{ Bindings: Env }>()

  app.get('/', async c => {
    const scope = await requireWorkspace(c)
    const window = c.req.query('window') as Window | undefined
    const rows = await scope.db.prepare(
      `SELECT id,target_words AS targetWords,window,starts_at AS startsAt,ends_at AS endsAt,
        active,created_at AS createdAt,updated_at AS updatedAt
       FROM writing_goals WHERE workspace_id=? AND user_id=? AND active=1${window ? ' AND window=?' : ''}
       ORDER BY starts_at DESC`
    ).bind(scope.workspaceId, scope.userId, ...(window ? [window] : [])).all()
    return c.json(rows.results.map((row) => goalOf(row as GoalRow)))
  })

  app.post('/', async c => {
    const scope = await requireWorkspace(c)
    const gate = await checkRateLimit(scope.db, `writing-goals:${scope.workspaceId}`, 30, 24 * 60 * 60_000)
    if (!gate.allowed) throw new HTTPException(429, { message: 'Writing goals are being saved too often. Try again tomorrow.' })
    const input = goalSchema.parse(await c.req.json())
    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    // One active goal per window (UNIQUE workspace,user,window,active): a new goal replaces the old one.
    await scope.db.batch([
      scope.db.prepare('DELETE FROM writing_goals WHERE workspace_id=? AND user_id=? AND window=?').bind(scope.workspaceId, scope.userId, input.window),
      scope.db.prepare(
        `INSERT INTO writing_goals (id,workspace_id,user_id,target_words,window,starts_at,ends_at,active,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,1,?,?)`
      ).bind(id, scope.workspaceId, scope.userId, input.targetWords, input.window, input.startsAt, input.endsAt, now, now),
    ])
    return c.json(goalOf({ id, targetWords: input.targetWords, window: input.window, startsAt: input.startsAt,
      endsAt: input.endsAt, active: 1, createdAt: now, updatedAt: now }), 201)
  })

  app.delete('/:id', async c => {
    const scope = await requireWorkspace(c)
    // Hard delete: a second soft-deleted goal for the same window would break UNIQUE(…,window,active). Nothing reads inactive rows.
    const result = await scope.db.prepare(
      `DELETE FROM writing_goals WHERE workspace_id=? AND user_id=? AND id=?`
    ).bind(scope.workspaceId, scope.userId, c.req.param('id')).run()
    if (!result.meta.changes) throw new HTTPException(404, { message: 'Writing goal not found' })
    return c.body(null, 204)
  })

  return app
}
