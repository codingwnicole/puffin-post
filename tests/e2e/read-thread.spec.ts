// Read it through, and the file the writer keeps. /api is mocked; the route has its own tests.
import { readFileSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'

const POSTS = [
  { blog: 'ash.tumblr.com', text: 'The ledger had not been opened.\n\nNine years, he thought.', url: 'https://www.tumblr.com/ash/1', mine: false },
  { blog: 'wren.tumblr.com', text: 'Wren set the lamp down.', url: 'https://www.tumblr.com/wren/2', mine: true },
]
const THREAD = { title: 'Wren and Ash', characterName: 'Wren', posts: POSTS, gaps: false }
const starter = (over: object) => ({ id: 's1', title: 'Wren × Ash', characterId: 'c1', rootBlogId: 'wren.tumblr.com', rootPostId: '2', postUrl: 'https://www.tumblr.com/wren/2', premise: '', description: '', archived: 1, finishedAt: '2026-12-01T00:00:00.000Z', ...over })
const branch = (over: object) => ({ id: 'b1', starterId: 's1', title: 'Wren × Ash', characterId: 'c1', characterName: 'Wren', partnerLabel: 'ash.tumblr.com', partnerId: null, status: 'their_turn', notes: '', userRecap: '', rootPostId: '2', rootBlogId: 'wren.tumblr.com', latestPostId: null, lastPoster: null, description: '', lastActivityAt: '2026-12-01T00:00:00.000Z', partnerMuses: [], archivedAt: null, starterArchived: 1, iconObjectKey: null, ...over })

async function mock(page: Page, { thread = { json: THREAD } as Parameters<Route['fulfill']>[0], hand = false } = {}) {
  const over = hand ? { rootBlogId: 'manual' } : {}
  await page.route('**/api/**', route => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/api/branches/b1/thread') return route.fulfill(thread)
    let body: unknown = []
    if (pathname === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (pathname === '/api/starters/s1') body = { starter: starter(over), branches: [branch(over)] }
    else if (pathname === '/api/starters/options') body = { characters: [], partners: [] }
    else if (pathname === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

test("shows both writers in order, and downloads the writer's side", async ({ page }) => {
  await mock(page)
  await page.goto('/#read/b1')
  await expect(page.getByText('Read from Tumblr just now. Nothing here is saved.')).toBeVisible({ timeout: 15000 })
  const posts = page.getByRole('article')
  await expect(posts).toHaveCount(2)
  await expect(posts.first().getByRole('heading').getByRole('link', { name: 'ash.tumblr.com' })).toHaveAttribute('href', POSTS[0].url)
  await expect(posts.first()).toContainText('Nine years, he thought.')
  await expect(posts.last()).toContainText('Wren set the lamp down.')
  await expect(page.getByText("Your replies in full, with links to your partner's.")).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my replies' }).click()])
  expect(file.suggestedFilename()).toBe('Wren and Ash.html')
  const html = readFileSync(await file.path(), 'utf8')
  expect(html).toContain('Wren set the lamp down.')
  expect(html).toContain(POSTS[0].url)
  expect(html).not.toContain('Nine years')
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('Nine years')
  for (const width of [375, 1280]) { await page.setViewportSize({ width, height: 800 }); expect(await fits(page)).toBeLessThanOrEqual(0) }
})

test('says where posts are missing, and offers no file without a post of the writer’s own', async ({ page }) => {
  await mock(page, { thread: { json: { ...THREAD, gaps: true, posts: [{ ...POSTS[0], gapBefore: true }] } } })
  await page.goto('/#read/b1')
  await expect(page.getByText("Some posts here couldn't be read.")).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Download my replies' })).toHaveCount(0)
})

test('a failed read says why and can be tried again', async ({ page }) => {
  await mock(page, { thread: { status: 502, json: { error: "Tumblr didn't answer. Try again in a minute." } } })
  await page.goto('/#read/b1')
  await expect(page.getByRole('alert')).toContainText("Tumblr didn't answer.", { timeout: 15000 })
  await page.unroute('**/api/**')
  await mock(page)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
})

for (const hand of [false, true]) test(`"Read it through" on a finished thread's page and in Details: ${hand ? 'not for one added by hand' : 'offered'}`, async ({ page }) => {
  await mock(page, { hand })
  await page.goto('/#starter/s1')
  await expect(page.getByText('This thread is finished.', { exact: false })).toBeVisible({ timeout: 15000 })
  const link = page.getByRole('link', { name: 'Read it through' })
  await expect(link).toHaveCount(hand ? 0 : 1)
  await page.getByRole('button', { name: /thread details/ }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer).toBeVisible()
  await expect(drawer.getByRole('link', { name: 'Read it through' })).toHaveCount(hand ? 0 : 1)
  if (!hand) {
    await drawer.getByRole('link', { name: 'Read it through' }).click()
    await expect(page).toHaveURL(/#read\/b1$/)
    await expect(page.getByRole('article')).toHaveCount(2)
  }
})

test('a post without words says where to see it, and alone gives nothing to download', async ({ page }) => {
  await mock(page, { thread: { json: { ...THREAD, posts: [POSTS[0], { ...POSTS[1], text: '' }] } } })
  await page.goto('/#read/b1')
  const mine = page.getByRole('article').last()
  await expect(mine).toContainText('No words in this post.', { timeout: 15000 })
  await expect(mine.getByRole('link', { name: 'Open it on Tumblr.' })).toHaveAttribute('href', POSTS[1].url)
  await expect(page.getByRole('button', { name: 'Download my replies' })).toHaveCount(0)
})
