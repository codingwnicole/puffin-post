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
      '/api/goals': [{ id: 'g1', targetWords: 1000, window: 'week', wordsDone: 0, startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-08T00:00:00Z' }],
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

const PLAN = { id: 'p1', name: 'Old Marrow', faceclaim: null, notes: '', state: 'idea', iconObjectKey: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', resources: [], details: {} }

// Every write fails until ok() is called.
async function failing(page: Page, reads: Record<string, unknown>, status = 500, contentType = 'application/json', body = '{"error":"Request failed"}') {
  let works = false
  const sent: unknown[] = []
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname, method = route.request().method()
    if (method !== 'GET') {
      if (!works) return route.fulfill({ status, contentType, body })
      sent.push(route.request().postDataJSON()); return route.fulfill({ json: { id: 'new' } })
    }
    const base: Record<string, unknown> = { '/api/auth/session': { user: { id: 'u1' } }, '/api/tumblr-activity/unread-count': { count: 0 }, '/api/starters/options': { characters: [], partners: [] } }
    return route.fulfill({ json: reads[path] ?? base[path] ?? [] })
  })
  return { sent, ok: () => { works = true } }
}

test('a character idea survives a failed save and a reload, then clears once saved', async ({ page }) => {
  const api = await failing(page, { '/api/character-planner': { plans: [], hasMore: false, nextCursor: null } })
  await page.goto('/#planner')
  await page.getByRole('button', { name: 'New character idea' }).first().click()
  await page.getByLabel('Working name').fill('Marrow')
  await page.getByLabel('Backstory').fill('Raised by the tide.')
  await page.getByRole('button', { name: 'Save to character ideas' }).click()
  await expect(page.getByRole('alert')).toContainText('Something went wrong on our side')
  await page.reload()
  await expect(page.getByLabel('Working name')).toHaveValue('Marrow')
  await expect(page.getByLabel('Backstory')).toHaveValue('Raised by the tide.')
  api.ok()
  await page.getByRole('button', { name: 'Save to character ideas' }).click()
  await expect(page.getByLabel('Working name')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'New character idea' }).first()).toBeVisible()
  await expect(page.getByLabel('Working name')).toHaveCount(0)
})

test('an edited idea is kept across a reload, and closing the editor asks first', async ({ page }) => {
  await failing(page, { '/api/character-planner': { plans: [PLAN], hasMore: false, nextCursor: null } })
  await page.goto('/#planner')
  await page.getByRole('button', { name: 'Edit idea' }).click()
  await page.getByLabel('Occupation').fill('Gravedigger')
  await page.reload()
  await expect(page.getByLabel('Occupation')).toHaveValue('Gravedigger')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard changes' }).click()
  await page.getByRole('button', { name: 'Edit idea' }).click()
  await expect(page.getByLabel('Occupation')).toHaveValue('')
})

test('public page: lists take spaces and new lines, and unsaved text comes back until discarded', async ({ page }) => {
  const api = await failing(page, { '/api/character-profiles/c1': { character: { id: 'c1', name: 'Marrow', card: null }, draft: null, share: null, quizSources: [], quizResults: [], quicklinks: [] } })
  await page.goto('/#character-profile/c1')
  await page.getByText('Quotes', { exact: true }).last().click()
  const quotes = page.getByRole('textbox', { name: 'Quotes' })
  await quotes.pressSequentially('the sea keeps\nwhat it takes')
  await expect(quotes).toHaveValue('the sea keeps\nwhat it takes')
  await page.getByRole('button', { name: 'Save private draft' }).click()
  await expect(page.getByRole('alert')).toContainText('Something went wrong on our side')
  await page.reload()
  await expect(page.getByText('Your unsaved changes are back.')).toBeVisible()
  await page.getByText('Quotes', { exact: true }).last().click()
  await expect(quotes).toHaveValue('the sea keeps\nwhat it takes')
  api.ok()
  await page.getByRole('button', { name: 'Save private draft' }).click()
  await expect(page.getByRole('button', { name: 'Discard unsaved changes' })).toHaveCount(0)
  expect(api.sent).toEqual([expect.objectContaining({ quotes: { enabled: false, entries: ['the sea keeps', 'what it takes'] } })])
})

const BRANCH = { id: 'b1', starterId: 's1', title: 'Harbor at dusk', description: '', status: 'your_turn', characterId: 'c1', characterName: 'Marrow', partnerId: null, partnerLabel: null, partnerMuses: [], notes: '', userRecap: null, nextCheckAt: null, lastActivityAt: null, postUrl: '', rootBlogId: 'manual', starterArchived: 0 }

test('thread notes and partner notes survive a failed save', async ({ page }) => {
  const api = await failing(page, { '/api/starters/s1': { starter: { id: 's1', title: 'Harbor at dusk', characterId: 'c1', rootBlogId: 'manual', postUrl: '', premise: '', description: '', archived: 0, finishedAt: null }, branches: [BRANCH] } })
  await page.goto('/#starter/s1')
  const notes = page.getByLabel('Notes for this reply')
  await notes.fill('Ask about the lamp.')
  await page.getByRole('button', { name: 'Add partner' }).click()
  await expect(page.getByRole('alert')).toContainText('Something went wrong on our side')
  await page.getByRole('button', { name: /Show thread details/ }).click()
  await page.getByLabel('Thread notes').fill('She lied.')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Thread notes')).toHaveCount(0)
  await page.reload()
  await expect(notes).toHaveValue('Ask about the lamp.')
  await page.getByRole('button', { name: /Show thread details/ }).click()
  await expect(page.getByLabel('Thread notes')).toHaveValue('She lied.')
  api.ok()
  await page.keyboard.press('Escape')
  await expect.poll(() => api.sent).toEqual([{ notes: 'She lied.' }])
  await page.getByRole('button', { name: 'Add partner' }).click()
  await expect(notes).toHaveValue('')
})

test('errors read as sentences, and the server\'s own explanations still come through', async ({ page }) => {
  await failing(page, {}, 502, 'text/html', '<html>Bad gateway</html>')
  await page.goto('/#support')
  const send = async () => { await page.getByLabel('Short title').fill('A title'); await page.getByLabel('Details').fill('Some details'); await page.getByRole('button', { name: 'Suggest feature' }).click() }
  await page.route('**/api/support', route => route.request().method() === 'GET' ? route.fulfill({ json: { items: [], canManage: false } }) : route.fallback())
  await page.reload()
  await send()
  await expect(page.getByRole('alert')).toContainText('Something went wrong on our side')
  await page.route('**/api/support', route => route.request().method() === 'POST' ? route.fulfill({ status: 429, contentType: 'text/plain', body: 'Too many posts today.' }) : route.fallback())
  await send()
  await expect(page.getByRole('alert')).toHaveText('Too many posts today.')
  await page.route('**/api/support', route => route.request().method() === 'POST' ? route.abort() : route.fallback())
  await send()
  await expect(page.getByRole('alert')).toContainText('Check your connection')
})

test('phone search button shows its name on keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await open(page, 'goals')
  const search = page.getByRole('button', { name: /Search \/ commands/ })
  await expect(search).toBeVisible()
  await page.keyboard.press('Tab')
  for (let i = 0; i < 6 && !await search.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  expect(await search.evaluate(el => getComputedStyle(el, '::after').visibility)).toBe('visible')
})
