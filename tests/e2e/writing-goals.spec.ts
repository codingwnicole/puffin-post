// Writing goals: progress on the goals page and under the writing box. /api is mocked; the routes have their own tests.
import { expect, test, type Page } from '@playwright/test'

test.use({ timezoneId: 'America/New_York' })

const goal = (id: string, window: string, targetWords: number, wordsDone: number) => ({ id, window, targetWords, wordsDone, periodEndsAt: '2027-01-04T05:00:00.000Z' })
const BRANCH = { id: 'b1', starterId: 's1', title: 'Harbor at dusk', characterId: 'c1', characterName: 'Wren', status: 'your_turn', rootBlogId: 'manual', description: 'Rain.', notes: '', userRecap: '', partnerMuses: [] }

async function open(page: Page, hash: string, goals: unknown[]) {
  const asked: string[] = [], posted: unknown[] = []
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), path = url.pathname
    if (path === '/api/goals') {
      if (route.request().method() === 'POST') { posted.push(route.request().postDataJSON()); return route.fulfill({ status: 201, json: {} }) }
      asked.push(url.searchParams.get('timezone') ?? '')
      return route.fulfill({ json: goals })
    }
    const body: Record<string, unknown> = {
      '/api/auth/session': { user: { id: 'u1' } },
      '/api/inbox': { branches: [], yourTurnCount: 0, overdueDraftCount: 0, dueSoonCount: 0 },
      '/api/starters/options': { characters: [], partners: [] },
      '/api/tumblr-activity/unread-count': { count: 0 },
      '/api/branches/b1/writing': { branch: BRANCH, draft: null },
    }
    return route.fulfill({ json: body[path] ?? [] })
  })
  await page.goto(`/#${hash}`)
  return { asked, posted }
}

test('each goal shows how far along it is, in the browser\'s time zone', async ({ page }) => {
  const { asked } = await open(page, 'goals', [goal('g1', 'week', 1000, 450), goal('g2', 'day', 1000, 1200), goal('g3', 'month', 500, 500)])
  await expect(page.getByText('450 of 1,000 words this week', { exact: true })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('progressbar', { name: '450 of 1,000 words this week' })).toHaveJSProperty('value', 450)
  await expect(page.getByText('Goal met. 1,200 of 1,000 words today', { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: /today/ })).toHaveJSProperty('value', 1000)
  await expect(page.getByText('Goal met. 500 of 500 words this month', { exact: true })).toBeVisible()
  await expect(page.getByText(/replies you mark "I replied" on the writing page/)).toBeVisible()
  expect(asked[0]).toBe('America/New_York')
})

test('a writer with a goal can add another', async ({ page }) => {
  const { posted } = await open(page, 'goals', [goal('g1', 'week', 1000, 450)])
  await page.getByRole('button', { name: 'Add a goal' }).click({ timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Add a goal' })).toHaveCount(0)
  await page.getByLabel('Words', { exact: true }).fill('300')
  await page.getByRole('button', { name: 'Add goal', exact: true }).click()
  await expect.poll(() => posted).toEqual([{ targetWords: 300, window: 'day' }])
  await expect(page.getByRole('button', { name: 'Add a goal' })).toBeVisible()
})

test('a new goal is only a number and how often', async ({ page }) => {
  const { posted } = await open(page, 'goals', [])
  await page.getByRole('button', { name: 'Add a goal' }).click()
  const form = page.locator('.goal-form')
  await expect(form.locator('input, select')).toHaveCount(2)
  await form.getByLabel('Words').fill('300')
  await form.getByLabel('How often').selectOption('day')
  await form.getByRole('button', { name: 'Add goal' }).click()
  await expect.poll(() => posted).toEqual([{ targetWords: 300, window: 'day' }])
})

for (const width of [375, 1280]) test(`the writing page shows the shortest goal under the word count at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const { asked } = await open(page, 'write/b1', [goal('g3', 'month', 9000, 10), goal('g1', 'week', 1000, 450)])
  const mine = page.getByRole('region', { name: 'Your reply' })
  await expect(mine.getByRole('progressbar', { name: '450 of 1,000 words this week' })).toBeVisible({ timeout: 15000 })
  await expect(mine.getByRole('progressbar')).toHaveCount(1)
  expect((await mine.getByText('0 words', { exact: true }).boundingBox())!.y).toBeLessThan((await mine.getByRole('progressbar').boundingBox())!.y)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  expect(asked[0]).toBe('America/New_York')
})

test('the writing page shows nothing about goals when there are none', async ({ page }) => {
  const { asked } = await open(page, 'write/b1', [])
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeVisible({ timeout: 15000 })
  await expect.poll(() => asked.length).toBeGreaterThan(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})
