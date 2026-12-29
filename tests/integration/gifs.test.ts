import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { createApp } from '../../src/worker'

type Fixture = Awaited<ReturnType<typeof trackingFixture>>
const MB = 1024 * 1024
const base = '/api/characters/character-a/gifs'

/** A GIF89a header padded to `size` bytes. */
function gifBytes(size = 32): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(size))
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0])
  return bytes
}

describe('character gif shelf', () => {
  let fixture: Fixture
  let pending: Promise<unknown>[]
  beforeEach(async () => { fixture = await trackingFixture(); pending = [] }, 30_000)
  afterEach(async () => { await Promise.all(pending); await fixture.dispose() })

  async function send(path: string, init: RequestInit = {}, tenant = 'a') {
    const { env, cookies } = fixture
    const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p) }, passThroughOnException: () => undefined } as unknown as ExecutionContext
    return createApp(env).request(path, { ...init, headers: { origin: env.APP_ORIGIN, cookie: fixture.cookies[tenant]!, ...init.headers } }, env, ctx)
  }
  const json = (path: string, method: string, body: unknown, tenant = 'a') => send(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, tenant)
  function upload(options: { bytes?: Uint8Array<ArrayBuffer>; name?: string; tags?: string[]; sourceUrl?: string; path?: string; tenant?: string; field?: string } = {}) {
    const form = new FormData()
    form.append(options.field ?? 'file', new File([options.bytes ?? gifBytes()], options.name ?? 'a.gif', { type: 'image/gif' }))
    if (options.tags) form.append('tags', JSON.stringify(options.tags))
    if (options.sourceUrl !== undefined) form.append('sourceUrl', options.sourceUrl)
    return send(options.path ?? base, { method: 'POST', body: form }, options.tenant)
  }
  const stored = async () => (await fixture.env.ICONS.list()).objects.map(o => o.key)
  const uploadId = async (path = base) => (await (await upload({ path })).json() as { id: string }).id

  it('stores a gif with its tags and gives the same bytes back', async () => {
    const res = await upload({ tags: [' Soft ', 'rain', 'soft'], sourceUrl: 'https://a.tumblr.com/post/1' })
    expect(res.status).toBe(201)
    const gif = await res.json() as { id: string }
    expect(gif).toMatchObject({ tags: ['soft', 'rain'], sourceUrl: 'https://a.tumblr.com/post/1', bytes: 32 })
    const second = await uploadId()
    const list = await (await send(base)).json() as { id: string }[]
    expect(list.map(g => g.id)).toEqual([second, gif.id])
    expect(list[1]).toEqual(gif)
    const file = await send(`${base}/${gif.id}/file`)
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(gifBytes())
    expect(file.headers.get('content-type')).toBe('image/gif')
    expect(file.headers.get('cache-control')).toContain('private')
    expect(file.headers.get('x-content-type-options')).toBe('nosniff')
    expect(file.headers.get('content-disposition')).toBeNull()

    const patched = await json(`${base}/${gif.id}`, 'PATCH', { tags: ['angry'], sourceUrl: null })
    expect(await patched.json()).toEqual({ ...gif, tags: ['angry'], sourceUrl: null })
    expect((await json(`${base}/${gif.id}`, 'PATCH', { sourceUrl: 'javascript:alert(1)' })).status).toBe(400)
    expect((await json(`${base}/${gif.id}`, 'PATCH', { tags: ['x'.repeat(41)] })).status).toBe(400)
    expect((await json(`${base}/${gif.id}`, 'PATCH', { tags: Array.from({ length: 13 }, (_, i) => `t${i}`) })).status).toBe(400)
  })

  it('downloads as an attachment named .gif', async () => {
    const file = await send(`${base}/${await uploadId()}/file?download=1`)
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename="[\w-]+\.gif"$/)
  })

  it('refuses a web page renamed .gif, a PNG, 10 MB + 1 byte, and a javascript: link', async () => {
    let puts = 0
    const { ICONS } = fixture.env
    fixture.env.ICONS = { put: async () => { puts++ } } as unknown as R2Bucket
    try {
      expect((await upload({ bytes: new TextEncoder().encode('<!doctype html><script>alert(1)</script>') })).status).toBe(415)
      expect((await upload({ bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) })).status).toBe(415)
      expect((await upload({ bytes: gifBytes(10 * MB + 1) })).status).toBe(413)
      expect((await upload({ sourceUrl: 'javascript:alert(1)' })).status).toBe(400)
      expect(puts).toBe(0)
    } finally { fixture.env.ICONS = ICONS }
  })

  it('accepts a 9 MB gif, while other routes keep the 5 MB limit', async () => {
    expect((await upload({ bytes: gifBytes(9 * MB) })).status).toBe(201)
    expect((await upload({ bytes: gifBytes(6 * MB), path: '/api/characters/character-a/moodboard', field: 'image' })).status).toBe(413)
  })

  it('stops at 150 per account across characters', async () => {
    const { DB } = fixture.env
    await DB.prepare("INSERT INTO characters (id,workspace_id,name) VALUES ('second','a','Second')").run()
    await DB.batch(Array.from({ length: 149 }, (_, i) => DB.prepare("INSERT INTO character_gifs (workspace_id,id,character_id,object_key,bytes,created_at) VALUES ('a',?,'second','k',1,'2026-01-01')").bind(`g${i}`)))
    expect((await upload()).status).toBe(201)
    const full = await upload()
    expect(full.status).toBe(409)
    expect(await full.text()).toContain('Your shelves hold 150 gifs. Remove one to add another.')
    expect(await stored()).toHaveLength(1)
    expect((await upload({ path: '/api/characters/character-b/gifs', tenant: 'b' })).status).toBe(201)
  })

  it('hides gifs from other accounts', async () => {
    const id = await uploadId()
    expect((await send(base, {}, 'b')).status).toBe(404)
    expect((await upload({ tenant: 'b' })).status).toBe(404)
    for (const path of [base, '/api/characters/character-b/gifs']) {
      expect((await send(`${path}/${id}/file`, {}, 'b')).status).toBe(404)
      expect((await json(`${path}/${id}`, 'PATCH', { tags: [] }, 'b')).status).toBe(404)
      expect((await send(`${path}/${id}`, { method: 'DELETE' }, 'b')).status).toBe(404)
    }
    expect(await stored()).toHaveLength(1)
  })

  it('deletes files with the gif, the character and the account', async () => {
    const id = await uploadId()
    expect((await send(`${base}/${id}`, { method: 'DELETE' })).status).toBe(204)
    await Promise.all(pending)
    expect(await stored()).toEqual([])
    expect((await send(`${base}/${id}/file`)).status).toBe(404)

    await uploadId()
    expect((await send('/api/characters/character-a', { method: 'DELETE' })).status).toBe(200)
    await Promise.all(pending)
    expect(await stored()).toEqual([])

    expect((await upload({ path: '/api/characters/character-b/gifs', tenant: 'b' })).status).toBe(201)
    expect((await json('/api/settings/account', 'DELETE', { confirm: 'DELETE' }, 'b')).status).toBe(204)
    expect(await stored()).toEqual([])
    expect(await fixture.env.DB.prepare('SELECT COUNT(*) AS n FROM character_gifs').first('n')).toBe(0)
  })

  it('keeps gifs off the public page', async () => {
    expect((await upload({ tags: ['zzsecrettag'] })).status).toBe(201)
    const share = await (await json('/api/characters/character-a/share', 'PUT', { style: 'card', showMoodboard: true, showPlaylist: true, showStats: true, indexable: false })).json() as { url: string }
    const page = await send(new URL(share.url).pathname)
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).not.toContain('/gifs/')
    expect(html).not.toContain('zzsecrettag')
  })
})
