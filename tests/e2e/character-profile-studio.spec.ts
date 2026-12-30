// Simple public pages, published with the old "Edit public page" editor, before mini sites took over from it.
import { expect, test, type Page } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173', ORIGIN = { origin: APP }
test.use({ baseURL: APP })

async function published(page: Page, id: string, draft: unknown) {
  expect((await page.request.put(`/api/character-profiles/${id}/draft`, { headers: ORIGIN, data: draft })).status()).toBe(200)
  return (await (await page.request.post(`/api/character-profiles/${id}/publish`, { headers: ORIGIN })).json() as { url: string }).url
}
async function character(page: Page) {
  await createSignedInUser(page, { skipPasswordSetup: true })
  return (await (await page.request.post('/api/characters', { data: { name: 'Wren Marlowe' }, headers: ORIGIN })).json() as { id: string }).id
}

for (const width of [320, 390]) test(`a simple page published before keeps its sections, order and moodboard at ${width}px`, async ({ page, browser }) => {
  const id = await character(page), base = `/api/characters/${id}`
  expect((await page.request.post(base + '/moodboard', { headers: ORIGIN, multipart: { image: { name: 'mood.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') } } })).status()).toBe(201)
  for (let index = 0; index <= 10; index++) expect((await page.request.post(base + '/moodboard/pin', { data: { url: `https://www.pinterest.com/pin/${987654321098 + index}/` }, headers: ORIGIN })).status()).toBe(201)
  expect((await page.request.put(base + '/card', { headers: ORIGIN, data: { theme: 'holo', likes: 'rain', facts: ['Reads too much'] } })).status()).toBe(200)
  const url = await published(page, id, { introduction: { enabled: true, text: 'Wren researches old stories. '.repeat(24) }, wishlist: { enabled: true, entries: ['Rivals to allies', 'A heist gone wrong'] }, moodboard: { enabled: true }, sectionOrder: ['moodboard', 'wishlist', 'introduction'] })

  const context = await browser.newContext({ viewport: { width, height: 844 } }), visitor = await context.newPage()
  await context.route('https://assets.pinterest.com/**', route => route.fulfill({ body: '' }))
  await visitor.goto(url)
  await expect(visitor.locator('.content-grid h2')).toHaveText(['Fun Facts', 'About', 'Moodboard', 'Want to write', 'Introduction'])
  await expect(visitor.getByText('Rivals to allies')).toBeVisible()
  await expect(visitor.getByTitle('Pinterest moodboard pin')).toHaveCount(11)
  await expect(visitor.locator('.mood-grid img')).toHaveJSProperty('naturalWidth', 1)
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  expect((await visitor.locator('.content-grid .profile-module').first().boundingBox())?.width).toBeGreaterThan(width - 90)
  await context.close()

  // Its editor's address opens the mini site now, and sharing leads there too.
  await page.setViewportSize({ width, height: 844 })
  await page.goto(`/#character-profile/${id}`)
  await expect(page.getByRole('button', { name: /^Sugar shop/ })).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  await page.goto(`/#character/${id}`)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Manage pictures in the mini site' })).toHaveAttribute('href', `#mini-site/${id}`)
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: 'Show moodboard' })).toHaveCount(0)
})

test('moodboard visibility chosen in sharing carries over, and an empty moodboard stays hidden', async ({ page }) => {
  const id = await character(page)
  expect((await page.request.put(`/api/characters/${id}/share`, { headers: ORIGIN, data: { style: 'card', showMoodboard: true, showPlaylist: false, showStats: false, indexable: false } })).status()).toBe(201)
  const { url } = await (await page.request.post(`/api/character-profiles/${id}/publish`, { headers: ORIGIN })).json() as { url: string }
  expect((await (await page.request.get(`/api/characters/${id}/share`)).json()).showMoodboard).toBeTruthy()
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Wren Marlowe' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Moodboard', exact: true })).toHaveCount(0)
})
