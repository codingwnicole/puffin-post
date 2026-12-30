import { afterEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>> | undefined
afterEach(async () => { await fixture?.dispose(); fixture = undefined })

it('keeps profile drafts private and publishes only enabled modules and explicitly public quiz results', async () => {
  fixture = await trackingFixture()
  const profile = { biography: { enabled: true, text: 'Approved public biography.' }, quizzes: { enabled: true } }
  expect((await fixture.request('/api/character-profiles/character-a/draft', 'PUT', profile)).status).toBe(200)
  expect((await fixture.request('/api/character-profiles/character-a', 'GET', undefined, 'b')).status).toBe(404)

  const sourceResponse = await fixture.request('/api/character-profiles/sources', 'POST', {
    title: 'A quiz', sourceUrl: 'https://example.com/quiz#results', category: 'alignment', tags: ['fantasy'],
  })
  expect(sourceResponse.status).toBe(201)
  const source = await sourceResponse.json() as { id: string; sourceUrl: string }
  expect(source.sourceUrl).toBe('https://example.com/quiz')
  const duplicate = await fixture.request('/api/character-profiles/sources', 'POST', {
    title: 'Same quiz', sourceUrl: 'https://example.com/quiz', tags: [],
  })
  expect((await duplicate.json() as { id: string; reused: boolean })).toMatchObject({ id: source.id, reused: true })
  expect((await fixture.request('/api/character-profiles/sources', 'POST', {
    title: 'Unsafe', sourceUrl: 'https://127.0.0.1/private', tags: [],
  })).status).toBe(400)

  const resultPayload = { quizSourceId: source.id, resultTitle: 'The Lantern', resultText: 'Public result text.', notes: 'private note secret', completedAt: '2026-11-24T12:00:00.000Z', visibility: 'public' }
  const publicResult = await fixture.request('/api/character-profiles/character-a/quizzes', 'POST', resultPayload)
  expect(publicResult.status).toBe(201)
  const privateResult = await fixture.request('/api/character-profiles/character-a/quizzes', 'POST', { ...resultPayload, resultTitle: 'Private result', resultText: 'private result secret', visibility: 'private' })
  expect(privateResult.status).toBe(201)
  const publicId = (await publicResult.json() as { id: string }).id
  expect((await fixture.request(`/api/character-profiles/character-b/quizzes/${publicId}`, 'PUT', resultPayload, 'b')).status).toBe(404)

  const publish = await fixture.request('/api/character-profiles/character-a/publish', 'POST')
  expect(publish.status).toBe(201)
  const share = await publish.json() as { url: string }
  const slug = new URL(share.url).pathname.split('/').pop()
  const draftOnly = { ...profile, biography: { enabled: true, text: 'Private draft change.' } }
  expect((await fixture.request('/api/character-profiles/character-a/draft', 'PUT', draftOnly)).status).toBe(200)
  const page = await fixture.request(`/c/${slug}`)
  const html = await page.text()
  expect(page.status).toBe(200)
  expect(html).toContain('Approved public biography.')
  expect(html).toContain('Public result text.')
  expect(html).not.toContain('Private draft change.')
  expect(html).not.toContain('private note secret')
  expect(html).not.toContain('private result secret')
})

it('publishes moodboard visibility without applying private draft edits or stale share settings', async () => {
  fixture = await trackingFixture()
  const { request, env } = fixture
  const profile = '/api/character-profiles/character-a'
  const sharePath = '/api/characters/character-a/share'
  const legacyOptions = { style: 'card', showMoodboard: true, showPlaylist: false, showStats: false, indexable: false }
  const legacy = await request(sharePath, 'PUT', legacyOptions)
  expect(legacy.status).toBe(201)
  const path = new URL((await legacy.json() as { url: string }).url).pathname

  await env.ICONS.put('moodboard-image', 'image contents', { httpMetadata: { contentType: 'image/png' } })
  await env.DB.prepare("INSERT INTO character_moodboard_items (id,workspace_id,character_id,position,kind,object_key,content_type) VALUES ('mood-image','a','character-a',0,'image','moodboard-image','image/png')").run()
  const image = path + '/m/mood-image'
  const expectPublicMoodboard = async (visible: boolean) => {
    expect((await request(image, 'GET', undefined, '')).status).toBe(visible ? 200 : 404)
    expect((await (await request(path, 'GET', undefined, '')).text()).includes('>Moodboard</h2>')).toBe(visible)
  }
  await expectPublicMoodboard(true)
  expect(await (await request(profile)).json()).toMatchObject({ share: { showMoodboard: 1 } })
  expect(await (await request(sharePath)).json()).toMatchObject({ moodboardManagedByProfile: false })

  expect((await request(profile + '/draft', 'PUT', { moodboard: { enabled: true } })).status).toBe(200)
  expect((await request(profile + '/publish', 'POST')).status).toBe(200)
  expect((await request(profile + '/draft', 'PUT', { moodboard: { enabled: false } })).status).toBe(200)
  await expectPublicMoodboard(true)

  expect((await request(profile + '/publish', 'POST')).status).toBe(200)
  expect(await (await request(profile)).json()).toMatchObject({ share: { showMoodboard: 0 } })
  expect(await (await request(sharePath)).json()).toMatchObject({ showMoodboard: 0, moodboardManagedByProfile: true })
  await env.DB.prepare("UPDATE character_shares SET show_moodboard=1 WHERE workspace_id='a' AND character_id='character-a'").run()
  await expectPublicMoodboard(false)
  expect(await (await request(sharePath, 'PUT', legacyOptions)).json()).toMatchObject({ showMoodboard: false, moodboardManagedByProfile: true })

  expect((await request(profile + '/unpublish', 'POST')).status).toBe(204)
  expect(await (await request(sharePath)).json()).toMatchObject({ showMoodboard: 0, moodboardManagedByProfile: false })
  await expectPublicMoodboard(false)
  expect((await request(sharePath, 'PUT', legacyOptions)).status).toBe(200)
  await expectPublicMoodboard(true)
})

it('sets the moodboard flag when publishing creates the share', async () => {
  fixture = await trackingFixture()
  const { request } = fixture
  const profile = '/api/character-profiles/character-a'
  expect((await request(profile + '/draft', 'PUT', { moodboard: { enabled: true } })).status).toBe(200)
  expect((await request(profile + '/publish', 'POST')).status).toBe(201)
  expect(await (await request(profile)).json()).toMatchObject({ share: { showMoodboard: 1 } })
  expect((await request(profile + '/unpublish', 'POST')).status).toBe(204)
  expect(await (await request('/api/characters/character-a/share')).json()).toMatchObject({ showMoodboard: 1, moodboardManagedByProfile: false })
})

it('saves a mini site and refuses one too big to store', async () => {
  fixture = await trackingFixture()
  const site = (pages: number) => ({ look: 'sugar', pages: Array.from({ length: pages }, (_, page) => ({ id: `page0${page}`, name: 'home',
    blocks: Array.from({ length: 20 }, (_, block) => ({ id: `block${block % 10}`, title: '', width: 'full', kind: 'moments', rows: Array(20).fill({ when: '', text: '€'.repeat(400) }) })) })) })
  const path = '/api/character-profiles/character-a/draft'
  const saved = await fixture.request(path, 'PUT', { site: site(1) })
  expect(saved.status).toBe(200)
  expect((await saved.json() as { site: { pages: unknown[] } }).site.pages).toHaveLength(1)
  expect((await fixture.request(path, 'PUT', { site: site(6) })).status).toBe(413)
})
