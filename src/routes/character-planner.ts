import { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Env } from '../worker'
import { updateAutoTitles } from '../db/repositories/titles'
import { requireWorkspace } from '../auth/sessions'
import { cardSchema } from './characters'
import { PLAN_DETAIL_FIELDS, PLAN_DETAIL_KEYS, type PlanDetailKey } from '../shared/plan-fields'
import { MAX_ICON_BYTES, deleteIconIfUnused, iconContentTypeAllowed, validatedRasterType } from '../storage/icons'

type DetailKey = PlanDetailKey
type PlanInput = { name?: string; faceclaim?: string | null; notes?: string | null; state?: 'idea' | 'developing' | 'ready'; details?: Partial<Record<DetailKey, unknown>> }

function cleanDetails(input: PlanInput['details']) {
  if (input === undefined) return null
  if (!input || typeof input !== 'object') throw new HTTPException(400, { message: 'Check the planner fields' })
  const out: Partial<Record<DetailKey, string>> = {}
  for (const key of PLAN_DETAIL_KEYS) {
    const value = typeof input[key] === 'string' ? (input[key] as string).trim().slice(0, key === 'backstory' ? 20000 : 2000) : ''
    if (value) out[key] = value
  }
  return JSON.stringify(out)
}

function cleanPlan(input: PlanInput, requireName = false) {
  const name = input.name?.trim()
  if (requireName && !name) throw new HTTPException(400, { message: 'Give this character idea a name or working title' })
  if (input.state && !['idea', 'developing', 'ready'].includes(input.state)) throw new HTTPException(400, { message: 'Choose a valid planning stage' })
  return { name: name?.slice(0, 200), faceclaim: input.faceclaim?.trim().slice(0, 200) || null, notes: input.notes?.trim().slice(0, 20000) ?? '', state: input.state, details: cleanDetails(input.details) }
}

async function requirePlan(c: Context<{ Bindings: Env }>, id: string) {
  const s = await requireWorkspace(c)
  const plan = await s.db.prepare('SELECT id FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId, id).first()
  if (!plan) throw new HTTPException(404, { message: 'Character plan not found' })
  return s
}

export function characterPlannerRoutes() {
  const app = new Hono<{ Bindings: Env }>()

  app.get('/', async c => {
    const s = await requireWorkspace(c)
    // Bounded paging for very large idea banks: ?limit= (default 100, max 200)
    // + ?before=<updatedAt> keyset cursor over (updated_at, name).
    const limit=Math.min(200,Math.max(1,Number(c.req.query('limit'))||100))
    const before=c.req.query('before')
    const [beforeAt,beforeId]=(before??'').split('|')
    const beforeParams:unknown[]=before?[s.workspaceId,beforeAt,beforeId??'',limit]:[s.workspaceId,limit]
    const beforeClause=before?' AND (updated_at, id) < (?, ?)':''
    const plans = await s.db.prepare(`SELECT id,name,faceclaim,notes,state,details,icon_object_key AS iconObjectKey,created_at AS createdAt,updated_at AS updatedAt FROM character_plans WHERE workspace_id=?${beforeClause} ORDER BY updated_at DESC, id DESC LIMIT ? `).bind(...beforeParams).all()
    const resourcePlanIds=plans.results.map(p=>p.id)
    const resources = resourcePlanIds.length ? await s.db.prepare(`SELECT id,plan_id AS planId,label,url FROM character_plan_resources WHERE workspace_id=? AND plan_id IN (${resourcePlanIds.map(()=>'?').join(',')}) ORDER BY created_at`).bind(s.workspaceId,...resourcePlanIds).all() : {results:[]}
    return c.json({ plans: plans.results.map(plan => ({ ...plan, details: JSON.parse(String(plan.details || '{}')), resources: resources.results.filter(resource => resource.planId === plan.id) })), hasMore: plans.results.length===limit, nextCursor: plans.results.length===limit ? `${plans.results[plans.results.length-1].updatedAt}|${plans.results[plans.results.length-1].id}` : null })
  })

  app.post('/', async c => {
    const s = await requireWorkspace(c), input = cleanPlan(await c.req.json<PlanInput>(), true), id = crypto.randomUUID()
    await s.db.prepare('INSERT INTO character_plans (id,workspace_id,name,faceclaim,notes,state,details) VALUES (?,?,?,?,?,?,?)').bind(id, s.workspaceId, input.name, input.faceclaim, input.notes, input.state ?? 'idea', input.details ?? '{}').run()
    return c.json({ id }, 201)
  })

  app.patch('/:id', async c => {
    const s = await requirePlan(c, c.req.param('id')), input = cleanPlan(await c.req.json<PlanInput>())
    const result = await s.db.prepare('UPDATE character_plans SET name=COALESCE(?,name),faceclaim=?,notes=?,state=COALESCE(?,state),details=COALESCE(?,details),updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=?').bind(input.name ?? null, input.faceclaim, input.notes, input.state ?? null, input.details, s.workspaceId, c.req.param('id')).run()
    if (!result.meta.changes) throw new HTTPException(404, { message: 'Character plan not found' })
    return c.body(null, 204)
  })

  app.post('/:id/add-to-cast', async c => {
    const s = await requirePlan(c, c.req.param('id'))
    const plan = await s.db.prepare('SELECT name,notes,details,faceclaim,icon_object_key AS iconObjectKey,source_character_id AS sourceCharacterId FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId,c.req.param('id')).first<{name:string;notes:string;details:string;faceclaim:string|null;iconObjectKey:string|null;sourceCharacterId:string|null}>()
    if (!plan) throw new HTTPException(404,{message:'Character plan not found'})
    // Planner fields travel with the idea: age goes on the trading card, the rest into the character's notes.
    const details = JSON.parse(plan.details || '{}') as Partial<Record<DetailKey, string>>
    const lines = [plan.faceclaim && `Look-alike: ${plan.faceclaim}`, ...PLAN_DETAIL_KEYS.filter(key => key !== 'age' && details[key]).map(key => `${PLAN_DETAIL_FIELDS[key]}: ${details[key]}`)].filter(Boolean)
    plan.notes = [plan.notes, ...lines].filter(Boolean).join('\n\n')
    const card = details.age ? JSON.stringify(cardSchema.parse({ age: details.age.slice(0, 30) })) : null
    const resources = await s.db.prepare('SELECT label,url FROM character_plan_resources WHERE workspace_id=? AND plan_id=?').bind(s.workspaceId,c.req.param('id')).all<{label:string;url:string}>()
    let characterId: string
    const batch: ReturnType<typeof s.db.prepare>[] = []
    // Every write runs only while the plan still exists, so two tabs (or a retry) adding the same idea
    // at once make one character: a D1 batch is one transaction, and the loser finds the plan gone.
    const planId = c.req.param('id'), planExists = 'EXISTS (SELECT 1 FROM character_plans WHERE workspace_id=? AND id=?)'
    const addLink = (resource: { label: string; url: string }) => batch.push(s.db.prepare(`INSERT INTO character_quicklinks (id,workspace_id,character_id,label,url) SELECT ?,?,?,?,? WHERE ${planExists}`).bind(crypto.randomUUID(),s.workspaceId,characterId,resource.label,resource.url,s.workspaceId,planId))
    if (plan.sourceCharacterId) {
      characterId = plan.sourceCharacterId
      batch.push(s.db.prepare(`UPDATE characters SET name=?,icon_object_key=COALESCE(?,icon_object_key),state='active',notes=?,card_json=COALESCE(card_json,?) WHERE workspace_id=? AND id=? AND ${planExists}`).bind(plan.name,plan.iconObjectKey,plan.notes,card,s.workspaceId,plan.sourceCharacterId,s.workspaceId,planId))
      for (const resource of resources.results) {
        const existing = await s.db.prepare('SELECT id FROM character_quicklinks WHERE workspace_id=? AND character_id=? AND url=?').bind(s.workspaceId,characterId,resource.url).first()
        if (!existing) addLink(resource)
      }
    } else {
      characterId = crypto.randomUUID()
      batch.push(s.db.prepare(`INSERT INTO characters (id,workspace_id,name,icon_object_key,state,notes,card_json) SELECT ?,?,?,?,?,?,? WHERE ${planExists}`).bind(characterId,s.workspaceId,plan.name,plan.iconObjectKey,'active',plan.notes,card,s.workspaceId,planId))
      for (const resource of resources.results) addLink(resource)
    }
    batch.push(s.db.prepare('DELETE FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId,planId))
    const results = await s.db.batch(batch)
    if (!results.at(-1)?.meta.changes) throw new HTTPException(404,{message:'Character plan not found'})
    if (plan.sourceCharacterId) await updateAutoTitles(s.db, s.workspaceId) // the plan may have renamed them
    return c.json({id:characterId,name:plan.name},201)
  })

  // Reverse of the character route's return-to-planner: undo a "moved to planner".
  // Puts the character back in its previous state; deletes the plan only if that move created it.
  app.post('/return-to-cast/:characterId', async c => {
    const s = await requireWorkspace(c), id = c.req.param('characterId')
    const body = await c.req.json<{ state?: string; deletePlan?: boolean }>().catch(() => ({} as { state?: string; deletePlan?: boolean }))
    const previous = body.state === 'hiatus' ? 'hiatus' : 'active', deletePlan = body.deletePlan !== false
    const plan = await s.db.prepare('SELECT id,name FROM character_plans WHERE workspace_id=? AND source_character_id=?').bind(s.workspaceId, id).first<{id:string;name:string}>()
    if (!plan) throw new HTTPException(404, { message: 'No planner idea for this character' })
    await s.db.batch([
      s.db.prepare("UPDATE characters SET state=? WHERE workspace_id=? AND id=? AND state='hiatus'").bind(previous, s.workspaceId, id),
      ...(deletePlan ? [s.db.prepare('DELETE FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId, plan.id)] : []),
    ])
    return c.json({ id, name: plan.name }, 200)
  })

  app.delete('/:id', async c => {
    const s = await requirePlan(c, c.req.param('id'))
    const plan=await s.db.prepare('SELECT icon_object_key AS iconObjectKey,source_character_id AS sourceCharacterId FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId,c.req.param('id')).first<{iconObjectKey:string|null;sourceCharacterId:string|null}>()
    // A plan returned from the cast still owns a hidden (hiatus) character. Deleting the idea must not
    // strand it as an invisible ghost: move it to Archived, where it stays visible and restorable.
    await s.db.batch([
      ...(plan?.sourceCharacterId ? [s.db.prepare("UPDATE characters SET state='archived' WHERE workspace_id=? AND id=? AND state='hiatus'").bind(s.workspaceId,plan.sourceCharacterId)] : []),
      s.db.prepare('DELETE FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId, c.req.param('id')),
    ])
    if(plan?.iconObjectKey)c.executionCtx.waitUntil(deleteIconIfUnused(s.db,c.env.ICONS,s.workspaceId,plan.iconObjectKey))
    return c.body(null, 204)
  })

  app.post('/:id/icon', async c => {
    const s=await requirePlan(c,c.req.param('id')),form=await c.req.formData(),file=form.get('icon')
    if(!(file instanceof File)||!iconContentTypeAllowed(file.type)||!file.size||file.size>MAX_ICON_BYTES)throw new HTTPException(400,{message:'Choose a JPG, PNG, WebP, or GIF up to 4 MB'})
    const contentType=await validatedRasterType(file),previous=await s.db.prepare('SELECT icon_object_key AS iconObjectKey FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId,c.req.param('id')).first<{iconObjectKey:string|null}>(),key=`character-plans/${s.workspaceId}/${c.req.param('id')}/${crypto.randomUUID()}`
    await c.env.ICONS.put(key,file.stream(),{httpMetadata:{contentType}})
    try{await s.db.prepare('UPDATE character_plans SET icon_object_key=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=?').bind(key,s.workspaceId,c.req.param('id')).run()}catch(error){await c.env.ICONS.delete(key);throw error}
    if(previous?.iconObjectKey)c.executionCtx.waitUntil(deleteIconIfUnused(s.db,c.env.ICONS,s.workspaceId,previous.iconObjectKey))
    return c.json({url:'/api/character-planner/'+c.req.param('id')+'/icon'},201)
  })

  app.get('/:id/icon', async c => {
    const s=await requirePlan(c,c.req.param('id')),plan=await s.db.prepare('SELECT icon_object_key AS iconObjectKey FROM character_plans WHERE workspace_id=? AND id=?').bind(s.workspaceId,c.req.param('id')).first<{iconObjectKey:string|null}>()
    if(!plan?.iconObjectKey)throw new HTTPException(404,{message:'Planner image not found'})
    const object=await c.env.ICONS.get(plan.iconObjectKey);if(!object)throw new HTTPException(404,{message:'Planner image not found'})
    return new Response(object.body,{headers:{'content-type':object.httpMetadata?.contentType??'application/octet-stream','cache-control':'private, max-age=300','x-content-type-options':'nosniff'}})
  })

  app.post('/:id/resources', async c => {
    const s = await requirePlan(c, c.req.param('id')), body = await c.req.json<{ label?: string; url?: string }>(), label = body.label?.trim()
    if (!label || !body.url) throw new HTTPException(400, { message: 'Resource label and URL are required' })
    let url: URL
    try { url = new URL(body.url) } catch { throw new HTTPException(400, { message: 'Use a valid link URL' }) }
    if (!['https:', 'http:'].includes(url.protocol)) throw new HTTPException(400, { message: 'Use a valid link URL' })
    const id = crypto.randomUUID()
    await s.db.batch([
      s.db.prepare('INSERT INTO character_plan_resources (id,workspace_id,plan_id,label,url) VALUES (?,?,?,?,?)').bind(id, s.workspaceId, c.req.param('id'), label.slice(0, 120), url.toString()),
      s.db.prepare('UPDATE character_plans SET updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=?').bind(s.workspaceId, c.req.param('id')),
    ])
    return c.json({ id, label: label.slice(0, 120), url: url.toString() }, 201)
  })

  app.delete('/:id/resources/:resourceId', async c => {
    const s = await requirePlan(c, c.req.param('id'))
    const result = await s.db.prepare('DELETE FROM character_plan_resources WHERE workspace_id=? AND plan_id=? AND id=?').bind(s.workspaceId, c.req.param('id'), c.req.param('resourceId')).run()
    if (!result.meta.changes) throw new HTTPException(404, { message: 'Planner resource not found' })
    await s.db.prepare('UPDATE character_plans SET updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=?').bind(s.workspaceId, c.req.param('id')).run()
    return c.body(null, 204)
  })

  return app
}
