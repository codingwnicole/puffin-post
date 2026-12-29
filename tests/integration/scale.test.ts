import { afterEach, expect, it, vi } from 'vitest'
import worker, { createApp, type Env } from '../../src/worker'
import { trackingFixture } from './tracking-fixture'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('serves a shared page from the cache, but stops at once when the link is turned off', async () => {
  const fixture = await trackingFixture()
  try {
    const stored = new Map<string, Response>()
    vi.stubGlobal('caches', { open: async () => ({ match: async (key: string) => stored.get(key)?.clone(), put: async (key: string, value: Response) => { stored.set(key, value) } }) })
    const app = createApp(fixture.env), pending: Promise<unknown>[] = []
    const ctx = { waitUntil: (work: Promise<unknown>) => { pending.push(work) }, passThroughOnException: () => undefined } as unknown as ExecutionContext
    const { DB } = fixture.env
    await DB.prepare("INSERT INTO character_shares (id,workspace_id,character_id,slug,style) VALUES ('s','a','character-a','slug','card')").run()
    const visit = async (path = '/c/slug') => { const response = await app.request(path, {}, fixture.env, ctx); await Promise.all(pending); return response }

    const first = await visit()
    expect(first.headers.get('cache-control')).toContain('s-maxage=60')
    expect(await first.text()).toContain('Character a')
    await DB.prepare("UPDATE characters SET name='Renamed' WHERE id='character-a'").run()
    expect(await (await visit('/c/slug?utm=1')).text()).not.toContain('Renamed')
    await DB.prepare("UPDATE character_shares SET updated_at='later' WHERE id='s'").run()
    expect(await (await visit()).text()).toContain('Renamed')
    await DB.prepare("UPDATE character_shares SET disabled_by_moderator=1 WHERE id='s'").run()
    expect((await visit()).status).toBe(404)
    await DB.prepare("DELETE FROM character_shares WHERE id='s'").run()
    expect((await visit()).status).toBe(404)
  } finally { await fixture.dispose() }
}, 30_000)

it('lets browsers keep built files, but not the page a missing one falls back to', async () => {
  const get = async (path: string, type: string) => {
    const env = { APP_ORIGIN: 'https://site.test', ASSETS: { fetch: async () => new Response('x', { headers: { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate' } }) } } as unknown as Env
    return (await worker.fetch(new Request(`https://site.test${path}`) as never, env, {} as never)).headers.get('cache-control')
  }
  expect(await get('/assets/index-abc.js', 'text/javascript')).toContain('immutable')
  expect(await get('/assets/gone-abc.js', 'text/html; charset=utf-8')).not.toContain('immutable')
  expect(await get('/', 'text/html')).not.toContain('immutable')
})

it('answers a support report without waiting for the team email, even when that email fails', async () => {
  const fixture = await trackingFixture()
  try {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', async () => { throw new Error('mail is down') })
    expect((await fixture.request('/api/support', 'POST', { kind: 'feature', title: 'Calendar', description: 'A calendar would help' })).status).toBe(201)
  } finally { await fixture.dispose() }
}, 30_000)
