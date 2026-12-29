import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MOODBOARD_LIMIT } from '../../src/shared/embeds'
import { Side, emptyCard } from '../../src/web/components/TradingCard'
import { newBlock, type SiteBlock } from '../../src/shared/character-site'
import { createApp } from '../../src/worker'
import { trackingFixture } from './tracking-fixture'

const PROFILE = '/api/character-profiles/character-a', SHARE = '/api/characters/character-a/share'
const USED = '00000000-0000-4000-8000-000000000001', UNUSED = '00000000-0000-4000-8000-000000000002', DRAFT = '00000000-0000-4000-8000-000000000003', OTHER = '00000000-0000-4000-8000-000000000004'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52])
const SITE_MARK = 'data-frame='

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() })
afterEach(async () => { vi.unstubAllGlobals(); await fixture.dispose() })

const block = (kind: SiteBlock['kind'], value: Record<string, unknown> = {}) => ({ ...newBlock(kind, 'other'), ...value })
const note = (text: string) => block('note', { text })
const snapshot = (pictureId: string) => block('snapshots', { pictures: [{ pictureId, caption: '' }] })
const page = (id: string, ...blocks: unknown[]) => ({ id, name: `page ${id}`, blocks })
const site = (...pages: unknown[]) => ({ site: { look: 'sugar', pages } })

const visit = (path: string) => fixture.request(path, 'GET', undefined, '')
const text = async (path: string) => (await visit(path)).text()
const status = async (path: string) => (await visit(path)).status
async function draft(profile: unknown) { expect((await fixture.request(PROFILE + '/draft', 'PUT', profile)).status).toBe(200) }
async function publish(profile: unknown) {
  await draft(profile)
  const response = await fixture.request(PROFILE + '/publish', 'POST')
  expect(response.ok).toBe(true)
  return new URL((await response.json() as { url: string }).url).pathname
}
async function picture(id: string, workspace = 'a', character = 'character-a') {
  await fixture.env.ICONS.put(id, PNG, { httpMetadata: { contentType: 'image/png' } })
  await fixture.env.DB.prepare("INSERT INTO character_moodboard_items (id,workspace_id,character_id,position,kind,object_key,content_type) VALUES (?,?,?,0,'image',?,'image/png')").bind(id, workspace, character, id).run()
}

it("keeps today's page until a look is picked", async () => {
  const path = await publish({ biography: { enabled: true, text: 'Old bio' }, site: { pages: [page('aaaaaa', note('Not yet'))] } })
  const html = await text(path)
  expect(html).toContain('<main class="page">')
  expect(html).toContain('Old bio')
  expect(html).not.toContain('Not yet')
  expect(await status(path + '/p/aaaaaa')).toBe(404)
})

it('shows nothing from the draft until publishing', async () => {
  const path = await publish({})
  await draft(site(page('aaaaaa', note('Secret draft'))))
  expect(await text(path)).not.toContain('Secret draft')
  expect(await status(path + '/p/aaaaaa')).toBe(404)
  await fixture.request(PROFILE + '/publish', 'POST')
  expect(await text(path)).toContain(SITE_MARK)
  expect(await text(path)).toContain('Secret draft')
  await draft(site(page('aaaaaa', note('Next draft')), page('bbbbbb', note('New page'))))
  expect(await text(path)).not.toContain('Next draft')
  expect(await status(path + '/p/bbbbbb')).toBe(404)
})

it('serves each page at its own address', async () => {
  const path = await publish(site(page('aaaaaa', note('First words')), page('bbbbbb', note('Second words')), page('cccccc', note(''))))
  const first = await visit(path), second = await visit(path + '/p/bbbbbb')
  const html = await first.text(), other = await second.text()
  expect(html).toContain('First words')
  expect(html).not.toContain('Second words')
  expect(html).toContain(`href="${path}/p/bbbbbb"`)
  expect(html).not.toContain('/p/cccccc')
  expect(other).toContain('Second words')
  expect(other).not.toContain('First words')
  expect(await status(path + '/p/aaaaaa')).toBe(200)
  for (const response of [first, second]) {
    expect(response.headers.get('x-robots-tag')).toContain('noindex')
    expect(response.headers.get('content-security-policy')).toMatch(/default-src 'none';.*script-src 'self';.*font-src 'self';/)
  }
  for (const page of [html, other]) {
    expect(page).toContain('Make your own')
    expect(page).toContain(`action="${path}/report"`)
    expect(page).toContain('<script src="/share.js" defer>')
    expect(page).toContain('content="noindex,nofollow"')
    expect(page.match(/<title>/g)).toHaveLength(1)
  }
  expect(await status(path + '/p/zzzzzz')).toBe(404)
  expect(await status(path + '/p/cccccc')).toBe(404) // nothing on it to show
  expect((await visit(path + '/p/zzzzzz')).headers.get('content-security-policy')).toContain("default-src 'none'")
})

it('opens even when every page is empty', async () => {
  const path = await publish(site(page('aaaaaa', note(''))))
  expect(await status(path)).toBe(200)
  expect(await status(path + '/p/aaaaaa')).toBe(404)
  expect(await status(await publish(site()))).toBe(200)
})

it('shows a republished page at once', async () => {
  const stored = new Map<string, Response>()
  vi.stubGlobal('caches', { open: async () => ({ match: async (key: string) => stored.get(key)?.clone(), put: async (key: string, value: Response) => { stored.set(key, value) } }) })
  const app = createApp(fixture.env), pending: Promise<unknown>[] = []
  const ctx = { waitUntil: (work: Promise<unknown>) => { pending.push(work) }, passThroughOnException: () => undefined } as unknown as ExecutionContext
  const cached = async (path: string) => { const response = await app.request(path, {}, fixture.env, ctx); await Promise.all(pending); return { status: response.status, html: await response.text() } }
  const words = (n: number) => site(page('aaaaaa', note(`First ${n}`)), page('bbbbbb', note(`Second ${n}`)))

  const path = await publish(words(1)), addresses = [path, path + '/p/aaaaaa', path + '/p/bbbbbb']
  for (const address of addresses) expect((await cached(address)).html).toMatch(/(First|Second) 1/)
  expect(stored.size).toBe(3)
  await fixture.env.DB.prepare("UPDATE characters SET name='Renamed' WHERE id='character-a'").run()
  for (const address of addresses) expect((await cached(address)).html).not.toContain('Renamed') // really from the cache
  await publish(words(2))
  for (const address of addresses) expect((await cached(address)).html).toMatch(/(First|Second) 2/)
  await fixture.request(PROFILE + '/unpublish', 'POST')
  expect((await cached(path)).html).not.toContain('First')
  expect((await cached(addresses[2])).status).toBe(404)
  await publish(words(3))
  expect((await cached(addresses[2])).html).toContain('Second 3')
  await fixture.env.DB.prepare('UPDATE character_shares SET disabled_by_moderator=1').run()
  for (const address of addresses) expect((await cached(address)).status).toBe(404)
  await fixture.env.DB.prepare('UPDATE character_shares SET disabled_by_moderator=0').run()
  expect((await cached(addresses[2])).status).toBe(200)
  await fixture.request(SHARE, 'DELETE')
  for (const address of addresses) expect((await cached(address)).status).toBe(404)
}, 30_000)

it('serves only pictures the published site uses', async () => {
  for (const id of [USED, UNUSED, DRAFT]) await picture(id)
  await picture(OTHER, 'b', 'character-b')
  // The moodboard is on, but no piece shows it.
  const path = await publish({ moodboard: { enabled: true }, ...site(page('aaaaaa', snapshot(USED), snapshot(OTHER))) })
  await draft(site(page('aaaaaa', snapshot(DRAFT))))
  expect(await text(path)).toContain(`src="${path}/m/${USED}"`)
  expect(await text(path)).not.toContain(OTHER)
  expect(await status(`${path}/m/${USED}`)).toBe(200)
  for (const id of [UNUSED, DRAFT, OTHER]) expect(await status(`${path}/m/${id}`)).toBe(404)

  await publish(site(page('aaaaaa', block('section', { section: 'moodboard' }))))
  expect(await text(path)).toContain(`${path}/m/${UNUSED}`)
  expect(await status(`${path}/m/${UNUSED}`)).toBe(200)
  expect(await status(`${path}/m/${OTHER}`)).toBe(404)

  const banner = (id: string) => { const { site: value } = site(page('aaaaaa', snapshot(USED))); return publish({ site: { ...value, banner: id } }) }
  await banner(UNUSED)
  expect(await text(path)).toContain(`<div class="banner"><img src="${path}/m/${UNUSED}"`)
  expect(await status(`${path}/m/${UNUSED}`)).toBe(200)
  await banner(OTHER)
  expect(await text(path)).not.toContain(OTHER)
  for (const id of [UNUSED, OTHER]) expect(await status(`${path}/m/${id}`)).toBe(404)

  await publish(site(page('aaaaaa', snapshot(USED))))
  await fixture.request(`/api/characters/character-a/moodboard/${USED}`, 'DELETE')
  expect(await status(path)).toBe(200)
  expect(await text(path)).not.toContain(USED)
})

it('shows quizzes and links used by the site, public ones only', async () => {
  const quiz = { quizSourceId: null, resultTitle: 'The Lantern', notes: 'private notes', completedAt: '2026-11-24T12:00:00.000Z', visibility: 'public' }
  await fixture.request(PROFILE + '/quizzes', 'POST', quiz)
  await fixture.request(PROFILE + '/quizzes', 'POST', { ...quiz, resultTitle: 'Hidden result', visibility: 'private' })
  await fixture.request('/api/characters/character-a/quicklinks', 'POST', { label: 'Her tag', url: 'https://example.com/tag' })
  const written = { biography: { enabled: true, text: 'Unplaced biography' }, quizzes: { enabled: true }, quicklinks: { enabled: true } }
  const path = await publish({ ...written, ...site(page('aaaaaa', note('Hi'))) })
  for (const word of ['The Lantern', 'Her tag', 'Unplaced biography']) expect(await text(path)).not.toContain(word)

  await publish(site(page('aaaaaa', block('section', { section: 'quizzes' }), block('section', { section: 'quicklinks' }))))
  const html = await text(path)
  expect(html).toContain('The Lantern')
  expect(html).toContain('href="https://example.com/tag"')
  expect(html).not.toContain('Hidden result')
  expect(html).not.toContain('private notes')
})

it('works in all three ways to turn it off', async () => {
  const pages = site(page('aaaaaa', note('Words')), page('bbbbbb', note('More')))
  let path = await publish(pages)
  await fixture.request(PROFILE + '/unpublish', 'POST')
  expect(await text(path)).toContain('<main class="page">')
  expect(await status(path + '/p/bbbbbb')).toBe(404)

  await publish(pages)
  expect(await status(path + '/p/bbbbbb')).toBe(200)
  await fixture.request(SHARE, 'DELETE')
  for (const address of [path, path + '/p/bbbbbb']) expect(await status(address)).toBe(404)

  path = await publish(pages)
  await fixture.env.DB.prepare('UPDATE character_shares SET disabled_by_moderator=1').run()
  for (const address of [path, path + '/p/bbbbbb']) expect(await status(address)).toBe(404)
})

it('keeps the trading card as the link picture', async () => {
  await fixture.env.DB.prepare("UPDATE characters SET name='<b>Wren</b>' WHERE id='character-a'").run()
  const path = await publish(site(page('aaaaaa', block('card')), page('bbbbbb', note('More'))))
  await fixture.env.DB.prepare("UPDATE character_shares SET preview_object_key='preview'").run()
  for (const address of [path, path + '/p/bbbbbb']) {
    const html = await text(address)
    expect(html).toContain(`<meta property="og:image" content="${fixture.env.APP_ORIGIN}${path}/card.png">`)
    expect(html).toContain(`<link rel="canonical" href="${fixture.env.APP_ORIGIN}${address}">`)
    expect(html).not.toContain('<b>Wren')
  }
  expect(await text(path)).toContain('data-card-flip="public-card"')
  expect(await text(path + '/p/bbbbbb')).not.toContain('data-card-flip')
})

it('gives the first page with something on it one shared address', async () => {
  const path = await publish(site(page('aaaaaa', note('')), page('bbbbbb', note('First words')), page('cccccc', note('More'))))
  const shared = async (address: string) => (await text(address)).match(/(?<=rel="canonical" href="|og:url" content=")[^"]+/g)
  const { APP_ORIGIN } = fixture.env
  for (const address of [path, path + '/p/bbbbbb']) expect(await shared(address)).toEqual([APP_ORIGIN + path, APP_ORIGIN + path])
  expect(await shared(path + '/p/cccccc')).toEqual([`${APP_ORIGIN}${path}/p/cccccc`, `${APP_ORIGIN}${path}/p/cccccc`])
})

it('gives the front door the plain address and every page its own', async () => {
  const path = await publish({ site: { ...site(page('aaaaaa', note('First words'))).site, door: 'come in' } })
  const canonical = async (address: string) => (await text(address)).match(/(?<=rel="canonical" href=")[^"]+/)![0]
  expect(await text(path)).toContain(`<a class="button" href="${path}/p/aaaaaa">come in</a>`)
  expect(await text(path)).not.toContain('First words')
  expect(await text(path + '/p/aaaaaa')).toContain('First words')
  expect(await canonical(path)).toBe(fixture.env.APP_ORIGIN + path)
  expect(await canonical(path + '/p/aaaaaa')).toBe(`${fixture.env.APP_ORIGIN}${path}/p/aaaaaa`)
})

it('holds 36 pictures and the card still takes 12', async () => {
  await fixture.env.DB.batch(Array.from({ length: 35 }, (_, position) => fixture.env.DB
    .prepare("INSERT INTO character_moodboard_items (id,workspace_id,character_id,position,kind,pin_id) VALUES (?,'a','character-a',?,'pin','1234567890')").bind(`pin-${position}`, position)))
  const add = () => fixture.request('/api/characters/character-a/moodboard/pin', 'POST', { url: 'https://www.pinterest.com/pin/1234567890123/' })
  expect((await add()).status).toBe(201)
  const full = await add()
  expect(full.status).toBe(409)
  expect(await full.text()).toContain('36')

  const moodboard = Array.from({ length: MOODBOARD_LIMIT }, (_, i) => `/picture-${i}.png`)
  const card = renderToString(createElement(Side, { side: 'mood', name: 'Wren', profile: emptyCard(), stats: { total: 0, mine: 0, theirs: 0, rps: [] }, portrait: null, moodboard, uid: 'm' }))
  expect(card.match(/\/picture-\d+\.png/g)).toEqual(moodboard.slice(0, 12))
})

it('says whether visitors already see what is in the draft', async () => {
  const live = async () => (await (await fixture.request(PROFILE)).json() as { share: { live: boolean } | null }).share?.live
  expect(await live()).toBeUndefined()
  await publish(site(page('aaaaaa', note('Hello'))))
  expect(await live()).toBe(true)
  await draft(site(page('aaaaaa', note('Hello again'))))
  expect(await live()).toBe(false)
  await fixture.request(PROFILE + '/unpublish', 'POST')
  expect(await live()).toBe(false)
  // The editor's hints for empty pieces never reach a visitor.
  const path = await publish(site(page('aaaaaa', note('Hello'), note('')), page('bbbbbb')))
  expect(await text(path)).not.toContain('hint')
})
