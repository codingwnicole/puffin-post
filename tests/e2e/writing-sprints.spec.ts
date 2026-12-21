import { expect, test, type Browser } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173'
test.use({ baseURL: APP })

async function signedInPage(browser: Browser) {
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
  const context = await browser.newContext({ baseURL: APP, extraHTTPHeaders: { 'cf-connecting-ip': ip, origin: APP } })
  const page = await context.newPage()
  const email = `sprint-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`
  await createSignedInUser(page, { email, password: 'correct horse battery' })
  return { context, page }
}

test('solo sprint keeps replies separate, saves locally, and uploads totals only', async ({ browser }) => {
  const { context, page } = await signedInPage(browser)
  await page.goto('/#tools/sprints')
  await page.getByRole('button', { name: 'Expand desk' }).click() // the desk rail starts collapsed
  const pageStats = page.getByRole('main').getByRole('region', { name: 'Writing statistics' })
  const deskStats = page.getByRole('complementary', { name: 'Your desk' }).getByRole('region', { name: 'Writing statistics' })
  for (const stats of [pageStats, deskStats]) {
    await stats.locator('summary').click()
    await expect(stats.getByText('Finish a sprint to start your writing history.')).toBeVisible()
  }
  await page.getByRole('button', { name: 'Set up a solo timer' }).click()
  await page.getByLabel('Custom minutes').fill('1')
  await page.getByRole('button', { name: 'Start solo sprint' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()

  await page.getByLabel('Reply text').first().pressSequentially('first reply words')
  await page.getByRole('button', { name: 'Finish & Copy' }).click()
  // wait until the first reply is completed and the fresh blank reply exists, or the typing races the swap
  await expect(page.getByRole('status').filter({ hasText: 'Reply completed' })).toBeVisible()
  await page.getByLabel('Reply text').first().pressSequentially('second reply words')
  await page.getByRole('button', { name: 'Finish & Copy' }).click()

  let rejectFirstSave = true
  await page.route('**/api/sprints', async route => {
    if (route.request().method() === 'POST' && rejectFirstSave) {
      rejectFirstSave = false
      await route.fulfill({ status: 503, json: { error: 'Test save temporarily unavailable' } })
      return
    }
    await route.continue()
  })
  await page.getByRole('button', { name: 'End early' }).click()
  await expect(page.getByRole('alert')).toContainText('Test save temporarily unavailable')
  await expect(deskStats.getByText('Finish a sprint to start your writing history.')).toBeVisible()

  const savedHistory = page.waitForResponse(response => response.url().endsWith('/api/sprints') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Retry saving stats' }).click()
  expect((await savedHistory).status()).toBe(201)
  await expect(deskStats.getByText('Last sprint: 6 words · 2 replies')).toBeVisible()
  await expect(deskStats.locator('.sprint-stats-grid > div').filter({ hasText: 'All time' }).locator('strong')).toHaveText('6')

  const history = await (await page.request.get('/api/sprints')).json() as Array<{
    wordsCredited: number; repliesCompleted: number; title: string
  }>
  expect(history).toHaveLength(1)
  expect(history[0].wordsCredited).toBe(6)
  expect(history[0].repliesCompleted).toBe(2)
  expect(JSON.stringify(history)).not.toContain('first reply words')
  expect(JSON.stringify(history)).not.toContain('second reply words')

  const completedReplies = page.getByRole('region', { name: 'Completed replies' })
  await completedReplies.getByRole('button', { name: 'Expand', exact: true }).first().click()
  await completedReplies.getByRole('button', { name: 'Clear text, keep stats' }).click()
  await completedReplies.getByRole('button', { name: 'Clear text', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Reply text cleared' })).toBeVisible()
  await expect(deskStats.getByText('Last sprint: 6 words · 2 replies')).toBeVisible()

  await page.getByRole('link', { name: '← Timed writing', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Saved timed writing drafts' })).toBeVisible()
  await pageStats.locator('summary').click()
  await expect(pageStats.getByText('Last sprint: 6 words · 2 replies')).toBeVisible()
  await page.reload()
  // The saved draft and the sprint history both mention the totals once history loads, so name the draft line.
  await expect(page.getByText('Finished · 6 words · 2 replies')).toBeVisible()
  await context.close()
})

test('phone More opens writing statistics without leaving the current page', async ({ browser }) => {
  const { context, page } = await signedInPage(browser)
  try {
    const endedAt = new Date().toISOString()
    const startedAt = new Date(Date.parse(endedAt) - 60_000).toISOString()
    const saved = await page.request.post('/api/sprints', { data: {
      id: crypto.randomUUID(), title: 'Phone sprint', kind: 'solo', startedAt, endedAt,
      durationSeconds: 60, wordsCredited: 120, repliesCompleted: 2, goalWords: null, participantCount: 1,
    } })
    expect(saved.status()).toBe(201)
    let statsRequests = 0
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/api/sprints/stats') statsRequests++
    })
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto('/#dashboard')
    await page.getByRole('navigation', { name: 'Primary (phone)' }).getByRole('button', { name: 'More' }).click()
    const sheet = page.getByRole('dialog', { name: 'More' })
    const stats = sheet.getByRole('region', { name: 'Writing statistics' })
    const summary = stats.locator('summary')
    await expect(summary).toBeVisible()
    expect(statsRequests).toBe(0)
    await summary.click()
    await expect(stats.getByText('Last sprint: 120 words · 2 replies')).toBeVisible()
    expect(statsRequests).toBe(1)
    expect((await summary.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await expect(page).toHaveURL(/#dashboard$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await stats.getByRole('link', { name: 'View timed writing history' }).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Timed writing history' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('private room keeps guest reply text private while sharing progress', async ({ browser }) => {
  const { context, page: host } = await signedInPage(browser)
  await host.goto('/#tools/sprints')
  await host.getByRole('button', { name: 'Expand desk' }).click() // the desk rail starts collapsed
  const hostStats = host.getByRole('complementary', { name: 'Your desk' }).getByRole('region', { name: 'Writing statistics' })
  await hostStats.locator('summary').click()
  await expect(hostStats.getByText('Finish a sprint to start your writing history.')).toBeVisible()
  await host.getByRole('button', { name: 'Create room' }).click()
  await host.getByLabel('Room name').fill('Late night replies')
  await host.getByLabel('Your room display name').fill('Host')
  await host.getByLabel('Custom minutes').fill('1')
  await host.getByRole('button', { name: 'Create private room' }).click()
  await expect(host.getByRole('heading', { name: 'Late night replies' })).toBeVisible()
  await expect(host.locator('.sprint-room-panel [role="status"]')).toHaveText('Connected')

  const guestIp = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
  const guestContext = await browser.newContext({ baseURL: APP, extraHTTPHeaders: { 'cf-connecting-ip': guestIp, origin: APP } })
  const guest = await guestContext.newPage()
  await guest.goto(host.url())
  await guest.getByLabel('Display name').fill('Guest')
  await guest.getByRole('button', { name: 'Join sprint room' }).click()
  await expect(guest.getByRole('heading', { name: 'Writers' })).toBeVisible()
  await expect(host.getByText('Guest', { exact: true })).toBeVisible()

  await host.getByRole('button', { name: 'Start round' }).click()
  await expect(guest.getByText('The room timer is running.')).toBeVisible()
  await guest.getByLabel('Reply text').first().pressSequentially('private guest reply')
  await guest.getByRole('button', { name: 'Finish & Copy' }).click()
  await expect(host.getByText(/\b1 reply\b/)).toBeVisible()
  await expect(host.getByLabel('Reply text').first()).toHaveValue('')
  await expect(host.getByText('private guest reply')).toHaveCount(0)
  await host.getByRole('button', { name: 'End round' }).click()
  await expect(hostStats.getByText('Last sprint: 0 words · 0 replies')).toBeVisible()

  await guestContext.close()
  await context.close()
})
