import { expect, test, type Page } from '@playwright/test'

// Fixes from the 2026-12-29 design critique. API mocked.
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
const cast = [['c1', 'Wren Halloran', '#B4583A'], ['c2', 'Isolde Marchetti-Vane', '#7A5AA8'], ['c3', 'Kit', '#2E7D78'], ['c4', 'Dr. Amaru Quispe', '#3F6FA8']]
  .map(([id, name, color]) => ({ id, name, color, state: 'active', iconObjectKey: null, threadCounts: { total: 1, mine: 1, theirs: 0 } }))
const branches = cast.map((c, i) => ({
  id: `b${i}`, starterId: `s${i}`, title: i ? `Thread ${i}` : 'The ledger nobody opened in nine years, part two', characterId: c.id, characterName: c.name,
  partnerLabel: ['Ash', 'Juniper', 'Mo', 'Rowan'][i], partnerId: `p${i}`, status: 'your_turn', notes: '', rootPostId: 'x', rootBlogId: 'manual', latestPostId: null, lastPoster: null,
  description: 'The harbormaster had not slept in three days, and it showed in the way he folded the letter.', lastActivityAt: day(19 - i), createdAt: day(30),
  latestReplyExcerpt: null, partnerMuses: [], nextCheckAt: null, groupName: null, archivedAt: null, starterArchived: 0, refreshError: null, iconObjectKey: null,
}))

async function open(page: Page, hash: string, phone = true) {
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    let body: unknown = []
    if (path === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (path === '/api/inbox') body = { branches, yourTurnCount: 4, overdueDraftCount: 0, dueSoonCount: 0 }
    else if (path === '/api/characters') body = cast
    else if (path === '/api/starters/options') body = { characters: cast, partners: [], groups: [] }
    else if (path === '/api/starters/s0') body = { starter: { id: 's0', title: branches[0].title, characterId: 'c1', rootBlogId: 'manual', archived: 0, premise: '' }, branches: [branches[0]] }
    else if (path === '/api/tumblr-activity/unread-count') body = { count: 0 }
    else if (path === '/api/notifications/preferences') body = {}
    else if (path === '/api/activity-requirements') body = { requirements: [], groups: [], characters: [], blogs: [] }
    return route.fulfill({ json: body })
  })
  await page.goto(`/#${hash}`)
}

for (const hasTouch of [true, false]) test.describe(hasTouch ? 'touch' : 'mouse', () => {
  test.use({ hasTouch, isMobile: hasTouch, reducedMotion: 'reduce' } as object)

  test('phone Home shows the first owed reply and its button above the tab bar', async ({ page }) => {
    await open(page, 'dashboard')
    const button = page.locator('.owed-lane').getByRole('button', { name: 'I replied' }).first()
    await expect(button).toBeVisible()
    await expect(page.getByText(/Finish setting up/)).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `test-results/critique-home-${hasTouch}.png` })
    const box = (await button.boundingBox())!, bar = (await page.locator('.rd-tabbar').boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y)
    // The rows that moved are one tap away.
    await page.getByText('Sort and filter').click()
    await page.getByRole('group', { name: 'Filter by character' }).getByRole('button', { name: /Kit/ }).click()
    await expect(page.getByText('Sort and filter · 1 on')).toBeVisible()
  })
})

test('"Your turn" is plum on every desk theme, apart from the button beside it', async ({ page }) => {
  await open(page, 'dashboard', false)
  const badge = page.locator('.turn-badge.turn-your_turn').first()
  await expect(badge).toHaveCSS('background-color', 'rgb(134, 80, 106)')
  await expect(page.locator('.turn-action').first()).toHaveCSS('background-color', 'rgb(86, 113, 91)')
  await page.screenshot({ path: 'test-results/critique-home-1440.png' })
  await page.evaluate(() => { document.documentElement.dataset.desk = 'lavender' })
  await expect(page.locator('.turn-action').first()).not.toHaveCSS('background-color', 'rgb(86, 113, 91)')
  await expect(badge).toHaveCSS('background-color', 'rgb(134, 80, 106)')
})

test('phone Focus stays inside the screen when a thread title is long', async ({ page }) => {
  await open(page, 'tools/focus')
  await expect(page.locator('.focus-scene option')).toHaveCount(5)
  for (const box of await page.locator('.focus-timer, .focus-scene select, .focus-lengths button, .focus-history').evaluateAll(all => all.map(el => el.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(390)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/critique-focus.png' })
})

test("a thread's own page keeps the character's colour", async ({ page }) => {
  await open(page, 'starter/s0', false)
  await expect.poll(() => page.locator('.branch-card').evaluate(el => getComputedStyle(el).getPropertyValue('--cc').trim())).toBe('#B4583A')
})

for (const phone of [true, false]) test(`notification settings text clears the controls above it (${phone ? 'phone' : 'desktop'})`, async ({ page }) => {
  await open(page, 'settings', phone)
  const card = page.locator('.notification-preferences')
  await expect(card.getByRole('button', { name: 'Turn on browser push' })).toBeVisible()
  const gaps = await card.evaluate(el => [...el.querySelectorAll('fieldset .field-help')].map(help => { const above = help.previousElementSibling!; return help.getBoundingClientRect().top - Math.max(...[above, ...above.querySelectorAll('*')].map(x => x.getBoundingClientRect().bottom)) }))
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(0)
  await card.screenshot({ path: `test-results/critique-notifications-${phone}.png` })
})

test('phone Add a thread: Close stays on one line and Character comes before the optional details', async ({ page }) => {
  await open(page, 'quick-add')
  const dialog = page.getByRole('dialog', { name: 'Add a thread' })
  expect((await dialog.getByRole('button', { name: 'Close' }).boundingBox())!.height).toBeLessThanOrEqual(48)
  const top = async (label: RegExp) => (await dialog.getByLabel(label).first().boundingBox())!.y
  expect(await top(/^Character/)).toBeLessThan(await top(/Thread title/))
  await page.screenshot({ path: 'test-results/critique-add.png' })
})

test.describe('touch sizes', () => {
  test.use({ hasTouch: true, isMobile: true } as object)
  test('fields and buttons are at least 44px tall on a touch screen', async ({ page }) => {
    for (const hash of ['starter/s0', 'settings']) {
      await open(page, hash)
      await expect(page.locator('main select').first()).toBeVisible()
      const short = await page.locator('main :is(button, .button, select, input:not([type=checkbox]):not([type=radio]))').evaluateAll(all => all.filter(el => el.getBoundingClientRect().height > 1 && el.getBoundingClientRect().height < 43.5).map(el => el.outerHTML.slice(0, 120)))
      expect(short, hash).toEqual([])
    }
  })
})
