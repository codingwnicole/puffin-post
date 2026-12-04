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
  await expect(page.getByRole('heading', { name: 'Public profile studio' })).toBeVisible()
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

  page.once('dialog', dialog => dialog.accept())
  await quizzes.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(quizzes.getByText('Explorer', { exact: true })).toHaveCount(0)
  page.once('dialog', dialog => dialog.accept())
  await quizzes.getByRole('button', { name: 'Remove source' }).click()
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

