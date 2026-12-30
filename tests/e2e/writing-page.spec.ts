// The page where a reply is written. /api is mocked with a tiny draft store; the routes have their own tests.
import { expect, test, type Page, type Route } from '@playwright/test'

type Draft = { text: string; savedAt: string }
type Put = { text: string; baseSavedAt: string | null }
const BRANCH = {
  id: 'b1', starterId: 's1', title: 'Harbor at dusk', characterId: 'c1', characterName: 'Wren', partnerLabel: 'ash.tumblr.com', partnerId: null,
  status: 'your_turn', notes: 'She owes him a boat.', userRecap: 'They met at the docks.', rootPostId: '1', rootBlogId: 'wren.tumblr.com', latestPostId: '2', lastPoster: 'ash.tumblr.com',
  description: 'Rain on the docks.', lastActivityAt: '2026-12-20T00:00:00.000Z', partnerMuses: [], archivedAt: null, starterArchived: 0, iconObjectKey: null,
}
const POST = { blog: 'ash.tumblr.com', text: 'The ledger had not been opened.\n\nNine years, he thought.', url: 'https://www.tumblr.com/ash/2', isOpener: false }
const stamp = (n: number) => `2026-12-28T00:00:0${n}.000Z`

async function open(page: Page, { branch = {}, draft = null as Draft | null, latest = { json: POST } as Parameters<Route['fulfill']>[0], put = undefined as undefined | ((body: Put, n: number, route: Route) => Promise<unknown> | undefined) } = {}) {
  const puts: Put[] = [], calls: string[] = [], server = { draft }
  await page.route('**/api/**', async route => {
    const { pathname } = new URL(route.request().url()), method = route.request().method()
    calls.push(`${method} ${pathname}`)
    if (pathname === '/api/branches/b1/writing') return route.fulfill({ json: { branch: { ...BRANCH, ...branch }, draft: server.draft } })
    if (pathname === '/api/branches/b1/latest-post') return route.fulfill(latest)
    if (pathname === '/api/branches/b1/replied') return route.fulfill({ json: {} })
    if (pathname === '/api/branches/b1/draft') {
      const body = route.request().postDataJSON() as Put, n = puts.push(body)
      const special = put?.(body, n, route)
      if (special) return special
      server.draft = body.text ? { text: body.text, savedAt: stamp(n) } : null
      return route.fulfill({ json: { saved: true, savedAt: server.draft?.savedAt ?? null } })
    }
    let body: unknown = []
    if (pathname === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (pathname === '/api/inbox') body = { branches: [], yourTurnCount: 0, overdueDraftCount: 0, dueSoonCount: 0 }
    else if (pathname === '/api/starters/options') body = { characters: [], partners: [] }
    else if (pathname === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
  await page.goto('/#write/b1')
  const box = page.getByRole('textbox', { name: 'Your reply' }), mine = page.getByRole('region', { name: 'Your reply' })
  await expect(box).toBeVisible({ timeout: 15000 })
  return { box, mine, puts, calls, server }
}
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 })
const NOT_SAVED = 'Not saved yet. Your words are still here.'

test('typing saves once after a pause and counts words; their reply and the notes are there', async ({ page }) => {
  const { box, mine, puts } = await open(page)
  await expect(page.getByRole('heading', { name: 'ash', exact: true })).toBeVisible()
  await expect(page.getByText('Nine years, he thought.')).toHaveCSS('white-space-collapse', 'preserve')
  await expect(page.getByRole('link', { name: 'Open on Tumblr' })).toHaveAttribute('href', POST.url)
  await expect(page.getByText('They met at the docks.')).toBeHidden()
  await page.getByText('Your recap and notes').click()
  await expect(page.getByText('They met at the docks.')).toBeVisible()
  await expect(page.getByText('She owes him a boat.')).toBeVisible()
  await expect(page.locator('.rd-side').getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await box.pressSequentially('one two three', { delay: 30 })
  await expect(mine.getByText('3 words')).toBeVisible()
  expect(puts).toEqual([])
  await saved(page)
  expect(puts).toEqual([{ text: 'one two three', baseSavedAt: null }])
  await page.waitForTimeout(1800)
  expect(puts).toHaveLength(1)
})

test('words typed while a save is in flight stay and go with the next save, on the new base', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  const { box, puts, server } = await open(page, { put: (body, n, route) => n === 1 ? held.then(() => { server.draft = { text: body.text, savedAt: stamp(1) }; return route.fulfill({ json: { saved: true, savedAt: stamp(1) } }) }) : undefined })
  await box.fill('first')
  await expect.poll(() => puts.length).toBe(1)
  await box.fill('first and more')
  await page.waitForTimeout(1800) // the second pause ends while the first save is still out
  expect(puts).toHaveLength(1)
  release()
  await expect.poll(() => puts.length).toBe(2)
  expect(puts[1]).toEqual({ text: 'first and more', baseSavedAt: stamp(1) })
  await expect(box).toHaveValue('first and more')
  await saved(page)
})

test('a failed save says so, tries again, and a reload keeps the words', async ({ page }) => {
  let down = true
  const { box, mine, puts } = await open(page, { put: (_, __, route) => down ? route.fulfill({ status: 503, json: { error: 'Try later.' } }) : undefined })
  await box.fill('kept words')
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  await page.reload()
  await expect(box).toHaveValue('kept words')
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  down = false
  await mine.getByRole('button', { name: 'Try again' }).click()
  await saved(page)
  await expect(mine.getByRole('alert')).toHaveCount(0)
  expect(puts.at(-1)).toEqual({ text: 'kept words', baseSavedAt: null })
})

test('a save that landed but lost its answer is not mistaken for another device', async ({ page }) => {
  const { box, mine, puts, server } = await open(page, { put: (body, n, route) => {
    if (n === 1) { server.draft = { text: body.text, savedAt: stamp(1) }; return route.abort() }
    if (body.baseSavedAt !== server.draft!.savedAt) return route.fulfill({ json: { saved: false, ...server.draft } })
  } })
  await box.fill('one')
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  await box.fill('one two')
  await saved(page)
  await expect(page.getByText('Saved elsewhere')).toHaveCount(0)
  expect(puts.at(-1)).toEqual({ text: 'one two', baseSavedAt: stamp(1) })
})

for (const reload of [false, true]) test(`every unanswered save is known as the writer's own (${reload ? 'typing more, then a reload' : 'a second save fails outright'})`, async ({ page }) => {
  const { box, mine, puts, server } = await open(page, { put: (body, n, route) => {
    if (n === 1) { server.draft = { text: body.text, savedAt: stamp(1) }; return route.abort() }
    if (n === 2 && !reload) return route.abort()
    if (body.baseSavedAt !== server.draft!.savedAt) return route.fulfill({ json: { saved: false, ...server.draft } })
  } })
  await box.fill('one')
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  await box.fill('one two')
  if (reload) await page.reload()
  else {
    await expect.poll(() => puts.length).toBe(2)
    await mine.getByRole('button', { name: 'Try again' }).click()
  }
  await saved(page)
  await expect(box).toHaveValue('one two')
  await expect(mine.getByRole('heading', { name: 'Saved elsewhere' })).toHaveCount(0)
  expect(server.draft?.text).toBe('one two')
})

test('hiding the page saves at once, with a request that outlives it', async ({ page }) => {
  const { box, puts } = await open(page)
  await page.evaluate(() => { const real = window.fetch; window.fetch = (url, init) => { if (init?.method === 'PUT') Object.assign(window, { kept: init.keepalive }); return real(url, init) } })
  await box.fill('on the bus')
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await expect.poll(() => puts.length, { timeout: 1000 }).toBe(1)
  expect(await page.evaluate(() => (window as unknown as { kept: boolean }).kept)).toBe(true)
  await page.waitForTimeout(1800)
  expect(puts).toEqual([{ text: 'on the bus', baseSavedAt: null }])
})

test('a failed save is sent again when the browser is back online', async ({ page }) => {
  let down = true
  const { box, mine } = await open(page, { put: (_, __, route) => down ? route.abort() : undefined })
  await box.fill('through the tunnel')
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  down = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await saved(page)
})

test('a draft cleared elsewhere keeps the words in the box', async ({ page }) => {
  const { box, mine, puts } = await open(page, { draft: { text: 'start', savedAt: stamp(0) }, put: (body, _, route) => body.baseSavedAt ? route.fulfill({ json: { saved: false, text: '', savedAt: null } }) : undefined })
  await box.fill('start and more')
  await expect(mine.getByText('The draft was cleared.')).toBeVisible({ timeout: 8000 })
  await expect(box).toHaveValue('start and more')
  await mine.getByRole('button', { name: "Keep this device's version" }).click()
  await saved(page)
  expect(puts.at(-1)).toEqual({ text: 'start and more', baseSavedAt: null })
})

test('a save that hangs does not keep the page from opening again, or lose newer words when it ends', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  const { box, server } = await open(page, { put: (body, n, route) => {
    if (n === 1) return held.then(() => route.fulfill({ json: server.draft ? { saved: false, ...server.draft } : { saved: true, savedAt: stamp(1) } }))
    if (body.baseSavedAt !== (server.draft?.savedAt ?? null)) return route.fulfill({ json: { saved: false, ...server.draft } })
  } })
  await box.fill('slow')
  await page.getByRole('link', { name: 'Back to Home' }).click()
  await expect(box).toHaveCount(0)
  await page.goBack()
  await expect(box).toHaveValue('slow', { timeout: 8000 })
  await box.fill('slow and newer')
  release()
  await saved(page)
  await expect(box).toHaveValue('slow and newer')
  expect(server.draft?.text).toBe('slow and newer')
})

test('signing out saves the last words first, and asks when it cannot', async ({ page }) => {
  let down = true
  const { box, calls } = await open(page, { put: (_, __, route) => down ? route.fulfill({ status: 503, json: { error: 'Try later.' } }) : undefined })
  await box.fill('last words')
  await page.locator('.rd-side').getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('dialog', { name: /not saved/ }).getByRole('button', { name: 'Cancel' }).click()
  await expect(box).toHaveValue('last words')
  expect(calls).not.toContain('POST /api/auth/sign-out')
  down = false
  await page.locator('.rd-side').getByRole('button', { name: 'Sign out' }).click()
  await expect.poll(() => calls.filter(call => /^(PUT|POST) /.test(call)).slice(-2)).toEqual(['PUT /api/branches/b1/draft', 'POST /api/auth/sign-out'])
})

test('"I replied" ending after the writer left does not pull them Home', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  const { mine, calls } = await open(page)
  await page.route('**/api/branches/b1/replied', async route => { calls.push('replied'); await held; return route.fulfill({ json: {} }) })
  await mine.getByRole('button', { name: 'I replied' }).click()
  await expect.poll(() => calls).toContain('replied')
  await page.locator('.rd-side').getByRole('link', { name: 'Characters', exact: true }).click()
  await expect(mine).toHaveCount(0)
  const answered = page.waitForResponse('**/api/branches/b1/replied')
  release(); await answered
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/#characters$/)
})

test('an opening post without text says where to see it', async ({ page }) => {
  await open(page, { latest: { json: { ...POST, text: ' ', isOpener: true } } })
  const theirs = page.getByRole('region', { name: 'Their reply' })
  await expect(theirs.getByText('Opening post', { exact: true })).toBeVisible()
  await expect(theirs.getByText('This reply has no text. Open it on Tumblr to see it.')).toBeVisible()
})

test('leaving the page saves what was just typed, and coming back shows it', async ({ page }) => {
  const { box, puts } = await open(page)
  await box.fill('half a thought')
  await page.getByRole('link', { name: 'Back to Home' }).click()
  await expect.poll(() => puts.length).toBe(1)
  await page.goBack()
  await expect(box).toHaveValue('half a thought')
  await page.waitForTimeout(1800)
  expect(puts).toHaveLength(1)
})

for (const choice of ['mine', 'theirs'] as const) test(`a newer draft from elsewhere: both show and the writer picks ${choice}`, async ({ page }) => {
  const elsewhere = { text: 'from the phone', savedAt: stamp(9) }
  const { box, mine, puts } = await open(page, { draft: { text: 'start', savedAt: stamp(0) }, put: (body, _, route) => body.baseSavedAt === stamp(9) ? undefined : route.fulfill({ json: { saved: false, ...elsewhere } }) })
  await box.fill('from the laptop')
  await expect(mine.getByRole('heading', { name: 'On this device' })).toBeVisible({ timeout: 8000 })
  await expect(mine.getByRole('heading', { name: 'Saved elsewhere' })).toBeVisible()
  await expect(mine.getByText('from the phone')).toBeVisible()
  await expect(box).toHaveValue('from the laptop')
  await box.press('End')
  await box.pressSequentially(' too')
  await page.waitForTimeout(1800)
  expect(puts).toHaveLength(1)
  // A reload before choosing still shows both.
  await page.unroute('**/api/branches/b1/writing')
  await page.route('**/api/branches/b1/writing', route => route.fulfill({ json: { branch: BRANCH, draft: elsewhere } }))
  await page.reload()
  await expect(mine.getByRole('heading', { name: 'Saved elsewhere' })).toBeVisible()
  await expect(box).toHaveValue('from the laptop too')
  expect(puts).toHaveLength(1)
  await mine.getByRole('button', { name: choice === 'mine' ? "Keep this device's version" : 'Keep the one saved elsewhere' }).click()
  await saved(page)
  await expect(mine.getByRole('heading', { name: 'Saved elsewhere' })).toHaveCount(0)
  await expect(box).toHaveValue(choice === 'mine' ? 'from the laptop too' : 'from the phone')
  expect(puts.slice(1)).toEqual(choice === 'mine' ? [{ text: 'from the laptop too', baseSavedAt: stamp(9) }] : [])
})

for (const [status, error] of [[409, 'Reconnect Tumblr to read this post.'], [503, 'Tumblr is busy. Try again in a minute.']] as const) test(`their reply can fail with ${status} and drafts still save`, async ({ page }) => {
  const { box, puts } = await open(page, { latest: { status, json: { error } } })
  const theirs = page.getByRole('region', { name: 'Their reply' })
  await expect(theirs.getByRole('alert')).toContainText(error)
  await expect(theirs.getByRole('link', { name: 'Open on Tumblr' })).toHaveAttribute('href', 'https://www.tumblr.com/ash/2')
  await box.fill('still writing')
  await saved(page)
  expect(puts).toHaveLength(1)
})

test('a thread added by hand shows its premise and never asks Tumblr', async ({ page }) => {
  const { box, calls } = await open(page, { branch: { rootBlogId: 'manual', userRecap: '', notes: '' } })
  await expect(page.getByRole('region', { name: 'Premise' })).toContainText('Rain on the docks.')
  await expect(page.getByText('Your recap and notes')).toHaveCount(0)
  await box.fill('hello')
  await saved(page)
  expect(calls.filter(call => call.includes('latest-post'))).toEqual([])
})

test('a draft older than their reply can be kept or cleared, and clearing asks first', async ({ page }) => {
  const { box, mine, puts } = await open(page, { draft: { text: 'old words', savedAt: '2026-12-01T00:00:00.000Z' } })
  const notice = mine.getByText('This draft is from before their last reply.')
  await expect(notice).toBeVisible()
  await mine.getByRole('button', { name: 'Start fresh' }).click()
  const ask = page.getByRole('dialog', { name: /Harbor at dusk/ })
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(box).toHaveValue('old words')
  await mine.getByRole('button', { name: 'Keep it' }).click()
  await expect(notice).toHaveCount(0)
  expect(puts).toEqual([])
  await page.reload()
  await mine.getByRole('button', { name: 'Start fresh' }).click()
  await ask.getByRole('button', { name: 'Clear draft' }).click()
  await expect(box).toHaveValue('')
  await expect.poll(() => puts).toEqual([{ text: '', baseSavedAt: '2026-12-01T00:00:00.000Z' }])
  await expect(notice).toHaveCount(0)
})

test('Copy reply copies the exact text, or selects it when the clipboard is refused', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { box, mine } = await open(page)
  const text = 'Line one\n\n  “Line two” '
  await box.fill(text)
  await mine.getByRole('button', { name: 'Copy reply' }).click()
  await expect(mine.getByRole('status').filter({ hasText: /^Copied$/ })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')) })
  await mine.getByRole('button', { name: 'Copy reply' }).click()
  await expect(mine.getByRole('status').filter({ hasText: 'copy it by hand' })).toBeVisible()
  expect(await box.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(text)
})

test('"I replied" saves first, stays put when that fails, then goes Home', async ({ page }) => {
  let down = true
  const { box, mine, calls } = await open(page, { put: (_, __, route) => down ? route.fulfill({ status: 503, json: { error: 'Try later.' } }) : undefined })
  await box.fill('the end')
  await mine.getByRole('button', { name: 'I replied' }).click()
  await expect(mine.getByRole('alert')).toContainText(NOT_SAVED)
  await expect(mine.getByRole('button', { name: 'I replied' })).toBeEnabled()
  expect(calls).not.toContain('POST /api/branches/b1/replied')
  down = false
  await mine.getByRole('button', { name: 'I replied' }).click()
  await expect(page).toHaveURL(/#dashboard$/)
  const writes = calls.filter(call => /^(PUT|POST) .*(draft|replied)$/.test(call))
  expect(writes.slice(-2)).toEqual(['PUT /api/branches/b1/draft', 'POST /api/branches/b1/replied'])
})

test('phone stacks their reply, your reply, gifs; desktop puts the shelf beside the box', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { box } = await open(page)
  const theirs = page.getByRole('region', { name: 'Their reply' }), shelf = page.getByRole('region', { name: 'Gif shelf' })
  await expect(theirs.getByText('Nine years')).toBeVisible()
  await expect(shelf).toBeVisible()
  const boxes = async () => [(await theirs.boundingBox())!, (await box.boundingBox())!, (await shelf.boundingBox())!] as const
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  let [a, b, c] = await boxes()
  expect(a.y + a.height).toBeLessThanOrEqual(b.y)
  expect(b.y + b.height).toBeLessThanOrEqual(c.y)
  expect(await fits()).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 1280, height: 900 })
  ;[a, b, c] = await boxes()
  expect(c.x).toBeGreaterThanOrEqual(b.x + b.width)
  expect(c.y).toBeLessThan(b.y + b.height)
  expect(await fits()).toBeLessThanOrEqual(0)
})
