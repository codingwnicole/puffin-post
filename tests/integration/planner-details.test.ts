// Planner idea fields save, reload, and travel with the idea when it joins the cast.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })

it('saves planner fields, drops unknown keys, and carries them into the cast', async () => {
  const created = await fixture.request('/api/character-planner', 'POST', { name: 'Idea', faceclaim: 'Some art', details: { role: ' Lead ', age: '27', backstory: 'Grew up by the sea', bogus: 'x', traits: 5 } })
  expect(created.status).toBe(201)
  const { id } = await created.json() as { id: string }
  const list = await (await fixture.request('/api/character-planner')).json() as { plans: { id: string; details: Record<string, string> }[] }
  expect(list.plans.find(plan => plan.id === id)?.details).toEqual({ role: 'Lead', age: '27', backstory: 'Grew up by the sea' })

  expect((await fixture.request('/api/character-planner/' + id, 'PATCH', { name: 'Idea', faceclaim: 'Some art', notes: 'Hook', details: { role: 'Rival', age: '27' } })).status).toBe(204)
  const cast = await fixture.request('/api/character-planner/' + id + '/add-to-cast', 'POST')
  expect(cast.status).toBe(201)
  const character = await fixture.env.DB.prepare('SELECT notes,card_json AS card FROM characters WHERE id=?').bind((await cast.json() as { id: string }).id).first<{ notes: string; card: string }>()
  expect(character?.notes).toBe('Hook\n\nLook-alike: Some art\n\nRole: Rival')
  expect(JSON.parse(character!.card).age).toBe('27')
})

it('rejects planner fields that are not an object', async () => {
  expect((await fixture.request('/api/character-planner', 'POST', { name: 'Idea', details: 'nope' })).status).toBe(400)
})
