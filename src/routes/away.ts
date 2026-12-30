import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import { requireWorkspace } from '../auth/sessions'

export interface Away { since: string; until: string }

/** The writer's last trip, past or present; null if they never set one. */
export async function readAway(db: D1Database, workspaceId: string, userId: string) {
  return await db.prepare('SELECT away_since AS since, away_until AS until FROM notification_preferences WHERE workspace_id=? AND user_id=? AND away_until IS NOT NULL')
    .bind(workspaceId, userId).first<Away>() ?? null
}
export const isAway = (away: Away | null) => away !== null && Date.parse(away.until) > Date.now()

const body = z.object({
  until: z.iso.datetime({ offset: true }),
  timezone: z.string().min(1).max(80).refine(zone => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true } catch { return false } }),
}).strict()

export function awayRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  app.get('/', async c => {
    const scope = await requireWorkspace(c)
    return c.json(await readAway(scope.db, scope.workspaceId, scope.userId))
  })
  app.put('/', async c => {
    const scope = await requireWorkspace(c), input = body.parse(await c.req.json())
    const now = Date.now(), until = Date.parse(input.until)
    if (until <= now || until > now + 366 * 86_400_000) throw new HTTPException(400, { message: 'Pick a day within the next year' })
    // The time zone is written only with a new row, so a first trip never leaves reminders on UTC.
    await scope.db.prepare(`INSERT INTO notification_preferences (workspace_id,user_id,timezone,away_since,away_until) VALUES (?1,?2,?3,?4,?5)
      ON CONFLICT(workspace_id,user_id) DO UPDATE SET away_since=CASE WHEN away_until>?4 THEN away_since ELSE ?4 END, away_until=?5`)
      .bind(scope.workspaceId, scope.userId, input.timezone, new Date(now).toISOString(), new Date(until).toISOString()).run()
    return c.json(await readAway(scope.db, scope.workspaceId, scope.userId))
  })
  app.delete('/', async c => {
    const scope = await requireWorkspace(c), now = new Date().toISOString()
    await scope.db.prepare('UPDATE notification_preferences SET away_until=?1 WHERE workspace_id=?2 AND user_id=?3 AND away_until>?1')
      .bind(now, scope.workspaceId, scope.userId).run()
    return c.body(null, 204)
  })
  return app
}
