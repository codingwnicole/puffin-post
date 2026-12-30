import { afterEach, expect, it, vi } from 'vitest'
import { sendDuePushes, sendWorkspacePush } from '../../src/routes/push'
import type { Env } from '../../src/worker'

afterEach(() => vi.unstubAllGlobals())

it('backs off failed devices so the next batch reaches other writers, then retries after an hour', async () => {
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: String(i), workspaceId: 'ws', endpoint: `https://fcm.googleapis.com/device/${i}`, last: null as string | null }))
  const db = { prepare(sql: string) { return { bind(...args: string[]) { return {
    // The query binds cutoff, then now for the away date and both reminders; failed devices are deferred
    // to one hour before the 12-hour cutoff and must not be retried yet.
    async all() { return { results: rows.filter(row => !row.last || row.last < args[0]).slice(0, 9) } },
    async run() { const row = rows.find(row => row.id === args[1]); if (sql.startsWith('UPDATE') && row) row.last = args[0]; return {} },
  } } } } }
  const env = { DB: db, PUSH_VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)) } as unknown as Env
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Response('', { status: 503 }))
  vi.stubGlobal('fetch', fetcher)
  await sendDuePushes(env)
  expect(fetcher).toHaveBeenCalledTimes(9)
  expect(rows.slice(0, 9).every(row => row.last !== null)).toBe(true)
  expect(Date.now() - Date.parse(rows[0].last!)).toBeGreaterThanOrEqual(11 * 60 * 60_000 - 1000)
  await sendDuePushes(env)
  expect(fetcher).toHaveBeenCalledTimes(10)
  expect(fetcher.mock.calls[9][0]).toBe(rows[9].endpoint)
  rows[0].last = new Date(Date.now() - 12 * 60 * 60_000 - 1000).toISOString()
  await sendDuePushes(env)
  expect(fetcher.mock.calls[10][0]).toBe(rows[0].endpoint)
})

it('continues immediate notifications after one device throws', async () => {
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const rows = [
    { id: 'a', userId: 'user-a', endpoint: 'https://fcm.googleapis.com/a', globalMuted: 0, timezone: 'UTC', quietStart: null, quietEnd: null, enabled: 1 },
    { id: 'b', userId: 'user-b', endpoint: 'https://fcm.googleapis.com/b', globalMuted: 0, timezone: 'UTC', quietStart: null, quietEnd: null, enabled: 1 },
  ]
  const env = { DB: { prepare: () => ({bind: () => ({all: async () => ({results:rows})})}) }, PUSH_VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)) } as unknown as Env
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Response('', {status:201}))
  vi.stubGlobal('fetch', fetcher)
  await sendWorkspacePush(env, 'ws')
  expect(fetcher).toHaveBeenCalledTimes(2)
  // Push services reject unencrypted bodies; we send none.
  expect(fetcher.mock.calls[1][1].body).toBeUndefined()
})

it('serves a 65-byte uncompressed P-256 public key that browsers accept as applicationServerKey', async () => {
  const { publicKey: vapidPublicKey } = await import('../../src/routes/push')
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', key.privateKey)
  const encoded = vapidPublicKey(JSON.stringify(jwk))
  const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=')), c => c.charCodeAt(0))
  expect(bytes.length).toBe(65)
  expect(bytes[0]).toBe(4)
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey))
  expect([...bytes]).toEqual([...raw])
})
