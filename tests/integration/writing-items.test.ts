// Writing tools' favourites, history and custom items: per user, capped history, import/export round trip.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })

type Item = { id: string; list: string; key: string; payload: { text: string } }
const list = async (tool: string, tenant = 'a') => await (await fixture.request(`/api/writing-items?tool=${tool}`, 'GET', undefined, tenant)).json() as Item[]

it('starts blank, saves favourites once, and keeps them per workspace', async () => {
  expect(await list('prompt')).toEqual([])
  const favourite = { list: 'favorite', tool: 'prompt', key: 'prompt-001', payload: { text: 'A kettle, two cups.' } }
  expect((await fixture.request('/api/writing-items', 'POST', favourite)).status).toBe(201)
  expect((await fixture.request('/api/writing-items', 'POST', favourite)).status).toBe(201)
  expect((await list('prompt')).map(item => item.key)).toEqual(['prompt-001'])
  expect(await list('prompt', 'b')).toEqual([])
  const [saved] = await list('prompt')
  expect((await fixture.request(`/api/writing-items/${saved.id}`, 'DELETE', undefined, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/writing-items/${saved.id}`, 'DELETE')).status).toBe(204)
})

it('keeps only the newest 30 history entries and rejects bad payloads', async () => {
  for (let i = 0; i < 32; i++) await fixture.request('/api/writing-items', 'POST', { list: 'history', tool: 'name', payload: { text: `Name ${i}` } })
  const history = await list('name')
  expect(history).toHaveLength(30)
  expect(history.map(item => item.payload.text)).not.toContain('Name 0')
  expect((await fixture.request('/api/writing-items', 'POST', { list: 'custom', tool: 'name', payload: { text: 'Ada', script: '<b>' } })).status).toBe(400)
})

it('exports and imports favourites and custom items, skipping history', async () => {
  await fixture.request('/api/writing-items', 'POST', { list: 'custom', tool: 'prompt', payload: { text: 'The lighthouse keeps a guest book.', characterCount: '2', tone: ['fluff'] } })
  await fixture.request('/api/writing-items', 'POST', { list: 'history', tool: 'prompt', payload: { text: 'Old draw' } })
  const exported = await (await fixture.request('/api/writing-items/export')).json() as { items: unknown[] }
  expect(exported.items).toHaveLength(2)
  const imported = await (await fixture.request('/api/writing-items/import', 'POST', exported, 'b')).json() as { imported: number; skipped: number }
  expect(imported).toEqual({ imported: 1, skipped: 1 })
  expect((await list('prompt', 'b')).map(item => item.payload.text)).toEqual(['The lighthouse keeps a guest book.'])
})
