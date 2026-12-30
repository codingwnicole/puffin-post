import { expect, test } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173'
const ORIGIN = { origin: APP }
test.use({ baseURL: APP })

test('character profile studio saves privately, publishes approved sections, and fits a phone', async ({ page }) => {
  await createSignedInUser(page, { skipPasswordSetup: true })
  const created = await page.request.post('/api/characters', { data: { name: 'Wren Marlowe' }, headers: ORIGIN })
  expect(created.status()).toBe(201)
  const { id } = await created.json() as { id: string }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/#character-profile/${id}`)
  await expect(page.getByRole('heading', { name: 'Edit public page' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  const biography = page.locator('.profile-studio-sections details').filter({ has: page.locator('summary', { hasText: /^Biography$/ }) })
  await biography.locator('summary').click()
  await expect(biography.getByLabel('Show biography')).toBeVisible()
  await biography.getByLabel('Show biography').check()
  await biography.getByRole('textbox', { name: 'Biography' }).fill('Wren is a careful archivist with a stubborn streak.')
  await page.getByRole('button', { name: 'Save private draft' }).click()
  await expect(page.getByRole('status')).toContainText('Draft saved. It is still private')
  await expect(page.getByText('Publish profile')).toBeVisible()

  await page.getByRole('button', { name: 'Publish profile' }).click()
  await expect(page.getByRole('status')).toContainText('Profile published:')
  const publicLink = page.locator('.character-profile-studio a[target="_blank"]').last()
  const publicUrl = await publicLink.getAttribute('href')
  expect(publicUrl).toContain('/c/')
  await page.goto(publicUrl!)
  await expect(page.getByRole('heading', { name: 'Wren Marlowe' })).toBeVisible()
  await expect(page.getByText('Wren is a careful archivist with a stubborn streak.')).toBeVisible()
})

test('quiz changes preserve unsaved profile edits until the profile draft is saved', async ({ page }) => {
  await createSignedInUser(page, { skipPasswordSetup: true })
  const created = await page.request.post('/api/characters', { data: { name: 'Wren Marlowe' }, headers: ORIGIN })
  expect(created.status()).toBe(201)
  const { id } = await created.json() as { id: string }
  await page.goto(`/#character-profile/${id}`)

  const bio = page.locator('.profile-studio-sections details').filter({ has: page.locator('summary', { hasText: /^Biography$/ }) })
  await bio.locator('summary').click()
  await bio.getByLabel('Show biography').check()
  const biography = bio.getByRole('textbox', { name: 'Biography' })
  const text = 'Wren is writing a biography while organizing quiz results.'
  await biography.fill(text)

  const quizzes = page.locator('.profile-studio-sections details').filter({ has: page.locator('summary', { hasText: /^Quizzes & results$/ }) })
  await quizzes.locator('summary').click()
  await quizzes.getByLabel('Quiz title').fill('Personality quiz')
  await quizzes.getByLabel('Source URL').fill('https://example.com/personality-quiz')
  await quizzes.getByRole('button', { name: 'Save quiz source' }).click()
  await expect(quizzes.getByRole('link', { name: 'Open source' })).toHaveAttribute('href', 'https://example.com/personality-quiz')
  await expect(biography).toHaveValue(text)

  await quizzes.getByLabel('Result title').fill('Archivist')
  let allowReload!: () => void
  const reloadHeld = new Promise<void>(resolve => { allowReload = resolve })
  const studioUrl = `${APP}/api/character-profiles/${id}`
  await page.route(studioUrl, async route => {
    await reloadHeld
    await route.continue()
  }, { times: 1 })
  const reloading = page.waitForRequest(studioUrl)
  const latestText = 'Wren added another detail while the quiz was saving.'
  try {
    await quizzes.getByRole('button', { name: 'Save result' }).click()
    await reloading
    await biography.fill(latestText)
  } finally {
    allowReload()
  }
  await expect(quizzes.getByText('Archivist', { exact: true })).toBeVisible()
  await quizzes.getByRole('button', { name: 'Edit', exact: true }).click()
  await quizzes.getByLabel('Result title').fill('Explorer')
  await quizzes.getByRole('button', { name: 'Update result' }).click()
  await expect(quizzes.getByText('Explorer', { exact: true })).toBeVisible()

  await quizzes.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete result', exact: true }).click()
  await expect(quizzes.getByText('Explorer', { exact: true })).toHaveCount(0)
  await quizzes.getByRole('button', { name: 'Remove source' }).click()
  await page.getByRole('button', { name: 'Remove quiz link', exact: true }).click()
  await expect(quizzes.getByRole('link', { name: 'Open source' })).toHaveCount(0)
  await expect(biography).toHaveValue(latestText)
  await expect(bio.getByLabel('Show biography')).toBeChecked()
  await expect(page.getByRole('complementary', { name: 'Public profile preview' })).toContainText(latestText)

  const before = await page.request.get(`/api/character-profiles/${id}`)
  expect((await before.json()).draft.biography?.text ?? '').toBe('')
  await page.getByRole('button', { name: 'Save private draft' }).click()
  await expect(page.getByRole('status')).toContainText('Draft saved.')
  const after = await page.request.get(`/api/character-profiles/${id}`)
  expect((await after.json()).draft.biography.text).toBe(latestText)
})

for (const width of [320, 390]) {
  test(`publishes an ordered moodboard with existing items at ${width}px`, async ({ page, browser }) => {
    await createSignedInUser(page, { skipPasswordSetup: true })
    const created = await page.request.post('/api/characters', { data: { name: 'Wren Marlowe' }, headers: ORIGIN })
    expect(created.status()).toBe(201)
    const { id } = await created.json()
    const base = `/api/characters/${id}`
    const pinId = '987654321098'
    const pin = await page.request.post(base + '/moodboard/pin', { data: { url: `https://www.pinterest.com/pin/${pinId}/` }, headers: ORIGIN })
    expect(pin.status()).toBe(201)
    const image = await page.request.post(base + '/moodboard', { headers: ORIGIN, multipart: {
      image: { name: 'mood.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') },
    } })
    expect(image.status()).toBe(201)
    for (let index = 1; index <= 10; index++) {
      const extra = await page.request.post(base + '/moodboard/pin', { data: { url: `https://www.pinterest.com/pin/${987654321098 + index}/` }, headers: ORIGIN })
      expect(extra.status()).toBe(201)
    }
    const share = await page.request.put(base + '/share', { headers: ORIGIN, data: {
      style: 'card', showMoodboard: false, showPlaylist: false, showStats: false, indexable: false,
    } })
    expect(share.status()).toBe(201)
    const { url } = await share.json()
    const publicContext = await browser.newContext({ viewport: { width, height: 844 } })
    await publicContext.route('https://assets.pinterest.com/**', route => route.fulfill({ body: '' }))
    await page.route('https://assets.pinterest.com/**', route => route.fulfill({ body: '' }))
    const publicPage = await publicContext.newPage()
    const publicHeading = publicPage.getByRole('heading', { name: 'Moodboard', exact: true })

    await page.setViewportSize({ width, height: 844 })
    await page.goto(`/#character-profile/${id}`)
    await page.locator('summary', { hasText: /^Moodboard$/ }).click()
    const toggle = page.getByRole('checkbox', { name: 'Show moodboard' })
    await expect(toggle).toBeVisible()
    await expect(toggle).not.toBeChecked()
    await toggle.press('Space')
    await expect(toggle).toBeChecked()
    const preview = page.getByRole('complementary', { name: 'Public profile preview' })
    await expect(preview.getByTitle('Pinterest pin 1', { exact: true })).toHaveAttribute('src', `https://assets.pinterest.com/ext/embed.html?id=${pinId}`)
    await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 1)
    const manager = page.getByRole('link', { name: 'Manage moodboard' })
    await expect(manager).toHaveAttribute('href', `#character/${id}`)
    expect((await manager.boundingBox())?.height).toBeGreaterThanOrEqual(44)

    await page.getByLabel('Show introduction').check()
    await page.getByLabel('Short introduction').fill('Wren researches old stories. '.repeat(24))
    await page.getByText('Arrange public sections', { exact: true }).click()
    const moveUp = page.getByRole('button', { name: 'Move Moodboard up' })
    const order = page.getByRole('list', { name: 'Public section order' })
    expect((await moveUp.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    for (let index = 0; index < (await order.getByRole('listitem').count()) - 1; index++) await moveUp.press('Enter')
    await expect(moveUp).toBeDisabled()
    await expect(preview.getByRole('heading', { level: 3 })).toHaveText(['Moodboard', 'Introduction'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await page.getByRole('button', { name: 'Save private draft' }).click()
    await expect(page.getByRole('status')).toContainText('Draft saved.')
    await publicPage.goto(url)
    await expect(publicHeading).toHaveCount(0)

    await page.getByRole('button', { name: 'Publish profile' }).click()
    await expect(page.getByRole('status')).toContainText('Profile published:')
    await publicPage.reload()
    await expect(publicPage.locator('.content-grid h2')).toHaveText(['Moodboard', 'Introduction'])
    await expect(publicPage.getByTitle('Pinterest moodboard pin')).toHaveCount(11)
    await expect(publicPage.locator('.mood-grid img')).toHaveJSProperty('naturalWidth', 1)
    expect(await publicPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await manager.click()
    await expect(page.getByRole('list', { name: 'Moodboard tiles' })).toBeVisible()
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('link', { name: 'Manage pictures on your public page' })).toHaveAttribute('href', `#character-profile/${id}`)
    await expect(dialog.getByRole('checkbox', { name: 'Show moodboard' })).toHaveCount(0)
    await publicContext.close()
  })
}

test('Studio inherits legacy moodboard visibility, and empty published moodboards stay hidden', async ({ page }) => {
  await createSignedInUser(page, { skipPasswordSetup: true })
  const created = await page.request.post('/api/characters', { data: { name: 'Empty moodboard' }, headers: ORIGIN })
  const { id } = await created.json()
  const share = await page.request.put(`/api/characters/${id}/share`, { headers: ORIGIN, data: {
    style: 'card', showMoodboard: true, showPlaylist: false, showStats: false, indexable: false,
  } })
  expect(share.status()).toBe(201)
  const { url } = await share.json()

  await page.goto(`/#character-profile/${id}`)
  await page.locator('summary', { hasText: /^Moodboard$/ }).click()
  await expect(page.getByRole('checkbox', { name: 'Show moodboard' })).toBeChecked()
  await page.getByRole('button', { name: 'Publish profile' }).click()
  await expect(page.getByRole('status')).toContainText('Profile published:')
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Moodboard', exact: true })).toHaveCount(0)
})

test('want to write saves, previews, moves and publishes', async ({ page }) => {
  await createSignedInUser(page, { skipPasswordSetup: true })
  const created = await page.request.post('/api/characters', { data: { name: 'Wren Marlowe' }, headers: ORIGIN })
  const { id } = await created.json() as { id: string }
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`/#character-profile/${id}`)

  const section = page.locator('.profile-studio-sections details').filter({ has: page.locator('summary', { hasText: /^Want to write$/ }) })
  await section.locator('summary').click()
  await expect(section.getByText("Plots and dynamics you'd like. One per line. Anyone with your page link can read this.")).toBeVisible()
  await section.getByLabel('Show want to write').check()
  await section.getByRole('textbox', { name: 'Entries' }).fill('Rivals to allies\nA heist gone wrong')
  const preview = page.getByRole('complementary', { name: 'Public profile preview' })
  await expect(preview.getByRole('heading', { name: 'Want to write' })).toBeVisible()
  await expect(preview).toContainText('A heist gone wrong')

  await page.getByLabel('Show introduction').check()
  await page.getByLabel('Short introduction').fill('Hello.')
  await expect(preview.getByRole('heading', { level: 3 })).toHaveText(['Introduction', 'Want to write'])
  await page.getByText('Arrange public sections', { exact: true }).click()
  const moveUp = page.getByRole('button', { name: 'Move Want to write up' })
  for (let index = 0; index < 5; index++) await moveUp.click()
  await expect(preview.getByRole('heading', { level: 3 })).toHaveText(['Want to write', 'Introduction'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  await page.getByRole('button', { name: 'Publish profile' }).click()
  await expect(page.getByRole('status')).toContainText('Profile published:')
  const saved = await (await page.request.get(`/api/character-profiles/${id}`)).json()
  expect(saved.draft.wishlist).toEqual({ enabled: true, entries: ['Rivals to allies', 'A heist gone wrong'] })
  await page.goto(saved.share.url)
  await expect(page.locator('.content-grid h2')).toHaveText(['Want to write', 'Introduction'])
  await expect(page.getByText('Rivals to allies')).toBeVisible()
  // On a phone each section takes the full column, not half of it.
  expect((await page.locator('.content-grid .profile-module').first().boundingBox())?.width).toBeGreaterThan(300)
})
