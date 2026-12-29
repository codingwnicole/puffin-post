import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, hash: string) {
  const deleted: string[] = []
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'DELETE') { deleted.push(path); return route.fulfill({ json: {} }) }
    const body: Record<string, unknown> = {
      '/api/auth/session': { user: { id: 'u1' } },
      '/api/inbox': { summary: { yourTurn: 0, theirTurn: 0, queued: 0, archived: 0 }, branches: [] },
      '/api/tumblr-activity': { asks: [], mentions: [], threadCandidates: [], blogs: [], diagnostics: [] },
      '/api/tumblr-activity/unread-count': { count: 0 },
      '/api/starters/options': { characters: [], partners: [] },
      '/api/goals': [{ id: 'g1', targetWords: 1000, window: 'week', startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-08T00:00:00Z' }],
    }
    return route.fulfill({ json: body[path] ?? [] })
  })
  await page.goto(`/#${hash}`)
  return deleted
}

test('a delete dialog names the thing, names the action and dims the page', async ({ page }) => {
  const deleted = await open(page, 'goals')
  await page.getByRole('button', { name: 'Delete' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete your weekly goal of 1,000 words?' })
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate(el => getComputedStyle(el, '::backdrop').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(deleted).toEqual([])
  await page.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Delete goal' }).click()
  await expect.poll(() => deleted).toEqual(['/api/goals/g1'])
})

test('an empty quick note says what is missing, and typing clears it', async ({ page }) => {
  await open(page, 'goals')
  const desk = page.getByRole('complementary', { name: 'Your desk' })
  await desk.getByRole('button', { name: 'Expand desk' }).click()
  await desk.getByRole('button', { name: 'Save to Notebook' }).click()
  await expect(desk.getByRole('alert')).toHaveText('Write something first.')
  await desk.getByRole('textbox', { name: 'Quick note' }).fill('a')
  await expect(desk.getByRole('alert')).toHaveCount(0)
})

test('a character that is not archived gets an answer, not endless loading', async ({ page }) => {
  await open(page, 'character-shortcut/nobody')
  await expect(page.getByRole('heading', { name: "This character isn't archived" })).toBeVisible()
})

test('Tumblr activity with no blog connected offers one way forward', async ({ page }) => {
  await open(page, 'activity')
  await expect(page.getByRole('link', { name: 'Connect Tumblr' })).toHaveAttribute('href', '#connections')
  await expect(page.getByRole('heading', { name: 'Asks' })).toHaveCount(0)
})
