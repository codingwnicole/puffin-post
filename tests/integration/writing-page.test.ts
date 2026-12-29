import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
let id: string

beforeEach(async () => {
  fixture = await trackingFixture()
  expect((await fixture.request('/api/starters', 'POST', { characterId: 'character-a', title: 'Lamp', description: 'The lamp is out.' })).status).toBe(201)
  id = (await inbox()).branches[0].id
}, 30_000)
afterEach(async () => { await fixture?.dispose() })

const db = () => fixture.env.DB
async function inbox() { return await (await fixture.request('/api/inbox')).json() as { branches: any[] } }
const get = async () => await (await fixture.request(`/api/branches/${id}/writing`)).json() as any
const put = async (text: string, baseSavedAt: string | null) => {
  const response = await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text, baseSavedAt })
  expect(response.status).toBe(200)
  return await response.json() as any
}
const startedAt = async () => (await db().prepare("SELECT draft_started_at AS at FROM reply_branches WHERE workspace_id='a' AND id=?").bind(id).first<{ at: string | null }>())!.at

it('saves, reads back and clears a draft', async () => {
  expect(await get()).toMatchObject({ branch: { id }, draft: null })
  const saved = await put('Hello', null)
  expect(saved).toEqual({ saved: true, savedAt: expect.any(String) })
  expect((await get()).draft).toEqual({ text: 'Hello', savedAt: saved.savedAt })
  const started = await startedAt()
  expect(started).toBe(saved.savedAt)
  const again = await put('Hello there', saved.savedAt)
  expect(await startedAt()).toBe(started)
  expect(await put('', again.savedAt)).toEqual({ saved: true, savedAt: null })
  expect((await get()).draft).toBeNull()
  expect(await startedAt()).toBeNull()
})

it('does not overwrite a newer draft from another device', async () => {
  const first = await put('one', null)
  const second = await put('two', first.savedAt)
  expect(await put('three', first.savedAt)).toEqual({ saved: false, text: 'two', savedAt: second.savedAt })
  expect((await get()).draft.text).toBe('two')
})

it('keeps draft text out of the Home list', async () => {
  await put('secret words', null)
  const body = await inbox()
  expect(body.branches[0].hasDraft).toBe(1)
  expect(JSON.stringify(body)).not.toContain('secret words')
})

it('drops hasDraft once their newer reply is in', async () => {
  await put('mine', null)
  await db().prepare("UPDATE reply_branches SET last_activity_at='2999-01-01T00:00:00.000Z' WHERE workspace_id='a' AND id=?").bind(id).run()
  expect((await inbox()).branches[0].hasDraft).toBe(0)
})

it('replied moves the turn and keeps the draft', async () => {
  const saved = await put('kept', null)
  const response = await fixture.request(`/api/branches/${id}/replied`, 'POST')
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ id, status: 'their_turn' })
  expect((await get()).draft).toEqual({ text: 'kept', savedAt: saved.savedAt })
})

it('refuses another account and text over 100,000 characters', async () => {
  expect((await fixture.request(`/api/branches/${id}/writing`, 'GET', undefined, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text: 'x', baseSavedAt: null }, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/replied`, 'POST', undefined, 'b')).status).toBe(404)
  expect((await fixture.request(`/api/branches/${id}/draft`, 'PUT', { text: 'x'.repeat(100_001), baseSavedAt: null })).status).toBe(400)
  expect((await get()).draft).toBeNull()
  expect((await put('x'.repeat(100_000), null)).saved).toBe(true)
})
