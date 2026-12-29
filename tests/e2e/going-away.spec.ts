import { expect, test, type Page } from '@playwright/test'

// Going away: Settings sets the day you are back; Home is quiet until then and eases you in afterwards. API mocked.
const DAY = 86_400_000
const year = new Date().getFullYear() + 1
const away = { since: new Date(Date.now() - DAY).toISOString(), until: new Date(year, 0, 5).toISOString() }
const back = { since: new Date(Date.now() - 10 * DAY).toISOString(), until: new Date(Date.now() - 3_600_000).toISOString() }

const branches = (trip: typeof away) => Array.from({ length: 10 }, (_, i) => ({
  id: `b${i}`, starterId: `s${i}`, title: `Thread ${i}`, characterId: 'c1', characterName: 'Wren', partnerLabel: 'ash.tumblr.com',
  partnerId: null, status: 'your_turn', notes: '', rootPostId: '1', rootBlogId: 'wren.tumblr.com', latestPostId: null, lastPoster: null,
  description: '', lastActivityAt: new Date(Date.now() - (12 + i) * DAY).toISOString(), createdAt: new Date(Date.now() - 40 * DAY).toISOString(),
  latestReplyExcerpt: null, partnerMuses: [], userRecap: '', nextCheckAt: null, groupName: null, archivedAt: null, starterArchived: 0,
  refreshError: null, iconObjectKey: null, awaySince: trip.since, awayUntil: trip.until,
}))

async function signIn(page: Page, start: typeof away | null, writes: { method: string; body: unknown }[] = [], hash = '#dashboard', rows = branches) {
  let trip = start
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), method = route.request().method()
    let body: unknown = []
    if (url.pathname === '/api/away') {
      if (method === 'PUT') { const sent = route.request().postDataJSON(); writes.push({ method, body: sent }); trip = { since: new Date().toISOString(), until: sent.until } }
      if (method === 'DELETE') { writes.push({ method, body: null }); trip = back; return route.fulfill({ status: 204, body: '' }) }
      body = trip
    }
    else if (url.pathname === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (url.pathname === '/api/inbox') {
      const quiet = Boolean(trip && Date.parse(trip.until) > Date.now())
      body = { branches: trip ? rows(trip) : [], away: trip, yourTurnCount: quiet ? 0 : 10, overdueDraftCount: 0, dueSoonCount: 0 }
    }
    else if (url.pathname === '/api/characters') body = [{ id: 'c1', name: 'Wren', color: null, iconObjectKey: null, threadCounts: { total: 10, mine: 10, theirs: 0 } }]
    else if (url.pathname === '/api/reply-drafts') body = [{ id: 'd1', title: 'Ask about the sequel', purpose: 'plotting', state: 'open', notes: '', characterIds: [], characterId: null, partnerId: null, sourceUrl: null, reminderAt: new Date(Date.now() - DAY).toISOString() }]
    else if (url.pathname === '/api/starters/options') body = { characters: [{ id: 'c1', name: 'Wren' }], partners: [], groups: [] }
    else if (url.pathname === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
  await page.goto('/' + hash)
}

for (const width of [375, 1280]) test(`Settings pauses until the chosen day (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const writes: { method: string; body: unknown }[] = []
  await signIn(page, null, writes, '#settings')
  const section = page.getByRole('region', { name: 'Going away' })
  await expect(section).toContainText("Your RPs' activity rules keep their real deadlines.")
  await section.getByLabel("I'm back on").fill(`${year}-01-05`)
  await section.screenshot({ path: `.superpowers/shots/F-settings-${width}.png` })
  await section.getByRole('button', { name: 'Pause until then' }).click()
  await expect(section.getByRole('status')).toContainText("You're away until January 5.")
  const midnight = await page.evaluate(day => new Date(`${day}T00:00:00`).toISOString(), `${year}-01-05`)
  expect(writes).toEqual([{ method: 'PUT', body: { until: midnight, timezone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone) } }])
  await expect(section.getByRole('button', { name: "I'm back" })).toBeVisible()
})

for (const width of [375, 1280]) test(`Home is quiet while away, then eases back in (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const writes: { method: string; body: unknown }[] = []
  await signIn(page, away, writes)
  const home = page.locator('.rd-dashboard')
  await expect(home.getByRole('status').filter({ hasText: 'away' })).toContainText("You're away until January 5. Counts and reminders are paused.", { timeout: 15_000 })
  await expect(home.locator('article.branch-card')).toHaveCount(10)
  const chip = home.locator('.rd-cast-chip')
  await expect(chip).toContainText('10 threads')
  await expect(chip).not.toContainText('owed')
  await expect(home.getByText(/You owe|repl(y|ies) (to write|owed)|Replies you owe/)).toHaveCount(0)
  await page.screenshot({ path: `.superpowers/shots/F-home-away-${width}.png` })

  await home.getByRole('button', { name: "I'm back" }).click()
  expect(writes).toEqual([{ method: 'DELETE', body: null }])
  const lane = page.getByRole('region', { name: 'Replies you owe now' })
  await expect(chip).toContainText('10 owed')
  await expect(lane.locator('article')).toHaveCount(3)
  await expect(lane.locator('article').first()).toContainText('Thread 9') // longest waiting leads
  await expect(home.locator('article.branch-card')).toHaveCount(3) // the held ones are not listed lower down
  await expect(home.getByText('7 more are waiting.')).toBeVisible()
  await home.getByText('7 more are waiting.').evaluate(line => line.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: `.superpowers/shots/F-home-back-${width}.png` })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

  const search = home.getByLabel('Search titles and names'), sort = home.getByLabel('Sort by')
  if (!await search.isVisible()) await home.getByText('Sort and filter').click()
  await sort.selectOption('recent')
  await expect(lane.locator('article')).toHaveCount(10)
  await sort.selectOption('waiting')
  await expect(lane.locator('article')).toHaveCount(3)
  await search.fill('Thread')
  await expect(lane.locator('article')).toHaveCount(10)
  await search.fill('')
  await expect(lane.locator('article')).toHaveCount(3)
  await home.getByRole('button', { name: 'Show all', exact: true }).click()
  await expect(lane.locator('article')).toHaveCount(10)
})

test('a post date stays true after a trip: only an owed reply stops counting', async ({ page }) => {
  await signIn(page, back, [], '#dashboard', trip => [{ ...branches(trip)[0], status: 'their_turn' }])
  await expect(page.locator('article.branch-card .rd-wait')).toHaveText('Last post 12d', { timeout: 15_000 })
})

test('the Notebook counts no follow-ups as due while away', async ({ page }) => {
  await signIn(page, away, [], '#parking-lot')
  await expect(page.getByRole('heading', { name: 'No follow-ups due now' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('follow-up due now')).toHaveCount(0)
})
