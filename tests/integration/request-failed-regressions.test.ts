// "Request failed" hid why adding an RP or a thread broke. These paths must not 500.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture, starterInput } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })

it('explains a post Tumblr will not return instead of a bare 500', async () => {
  const stubbed = globalThis.fetch
  globalThis.fetch = async (input, init) => String(input).includes('/posts?id=') ? new Response('{}', { status: 404 }) : stubbed(input, init)
  try {
    const response = await fixture.request('/api/starters', 'POST', starterInput)
    expect(response.status).toBe(404)
    expect((await response.json() as { error: string }).error).toMatch(/Tumblr couldn't open that post/)
  } finally { globalThis.fetch = stubbed }
})

it('adding an RP name that already exists returns that RP instead of a 500', async () => {
  const first = await fixture.request('/api/rp-groups', 'POST', { name: 'avast' })
  const again = await fixture.request('/api/rp-groups', 'POST', { name: 'avast' })
  expect(first.status).toBe(201)
  expect(again.status).toBe(201)
  expect((await again.json() as { id: string }).id).toBe((await first.json() as { id: string }).id)
})
