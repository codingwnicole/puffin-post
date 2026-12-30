// The partner page. /api is mocked; GET/PATCH /partners/:id have their own tests.
import { expect, test, type Page } from '@playwright/test'

const branch = (id: string, title: string, extra: Record<string, unknown> = {}) => ({ id, starterId: `s-${id}`, title, characterId: 'c1', characterName: 'Wren', partnerId: 'p1', partnerLabel: 'ash.tumblr.com', status: 'your_turn', rootBlogId: 'manual', description: 'Rain.', notes: '', userRecap: '', partnerMuses: [], starterArchived: 0, ...extra })
const blog = (id: string, name: string) => ({ id, blogIdentifier: `${name}.tumblr.com`, displayLabel: `${name}.tumblr.com` })
const EVERY = [branch('b1', 'Harbor at dusk'), branch('b2', 'The ledger', { status: 'archived', starterArchived: 1, starterFinishedAt: '2026-12-01T00:00:00.000Z' }), branch('b3', 'Cold tea', { status: 'archived', archivedAt: '2026-12-01T00:00:00.000Z' })]
const person = (extra: Record<string, unknown> = {}) => ({ id: 'p1', displayLabel: 'ash.tumblr.com', blogs: [blog('p1', 'ash')], threads: EVERY, plots: [{ id: 'd1', title: 'A heist', notes: 'Over the winter.' }], ...extra })

async function open(page: Page, hash: string, state: { data: unknown; failPlot?: boolean }) {
  const sent: { method: string; path: string; body: unknown }[] = []
  await page.route('**/api/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method()
    if (method !== 'GET') sent.push({ method, path, body: request.postDataJSON() })
    if (method === 'POST' && path === '/api/reply-drafts') return state.failPlot ? route.fulfill({ status: 500, json: { error: 'The Notebook is closed.' } }) : route.fulfill({ status: 201, json: {} })
    const body: Record<string, unknown> = {
      '/api/auth/session': { user: { id: 'u1' } },
      '/api/partners': [{ ...blog('p1', 'ash'), sameAs: null }, { ...blog('p2', 'birch'), sameAs: null }, { ...blog('p3', 'cedar'), sameAs: 'p2' }],
      '/api/partners/p1': state.data,
      '/api/characters': [{ id: 'c1', name: 'Wren', color: '#336699' }],
      '/api/starters/options': { characters: [], partners: [] },
      '/api/inbox': { branches: [EVERY[0]], yourTurnCount: 1, overdueDraftCount: 0, dueSoonCount: 0 },
      '/api/tumblr-activity/unread-count': { count: 0 },
    }
    return route.fulfill({ json: body[path] ?? [] })
  })
  await page.goto(`/#${hash}`)
  return { sent }
}
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

test('threads and plots are sorted into sections, with the character colour', async ({ page }) => {
  await open(page, 'partner/p1', { data: person() })
  await expect(page.getByRole('heading', { level: 1, name: '@ash' })).toBeVisible({ timeout: 15000 })
  await expect(section(page, 'Current threads').locator('article')).toContainText('Harbor at dusk')
  await expect(section(page, 'Current threads').locator('article')).toHaveCount(1)
  await expect(section(page, 'Current threads').locator('article')).toHaveAttribute('style', /--cc:\s*#336699/)
  await expect(section(page, 'Finished threads').locator('article')).toContainText('The ledger')
  await expect(section(page, 'Put away').locator('article')).toContainText('Cold tea')
  await expect(section(page, "Plots you've talked about")).toContainText('A heist')
  await expect(section(page, "Plots you've talked about")).toContainText('Over the winter.')
})

test('a partner with nothing yet shows one line per section and no Put away', async ({ page }) => {
  await open(page, 'partner/p1', { data: person({ threads: [], plots: [] }) })
  await expect(section(page, 'Current threads')).toContainText('No current threads with them.', { timeout: 15000 })
  await expect(section(page, "Plots you've talked about")).toContainText('No plots noted yet.')
  await expect(section(page, 'Finished threads')).toContainText('No finished threads yet.')
  await expect(section(page, 'Put away')).toHaveCount(0)
})

test('a plot is saved for this partner, and the words stay when saving fails', async ({ page }) => {
  const state = { data: person(), failPlot: true }
  const { sent } = await open(page, 'partner/p1', state)
  const title = page.getByLabel('Plot', { exact: true }), notes = page.getByLabel('Notes about the plot')
  await title.fill('Masked ball', { timeout: 15000 }); await notes.fill('Masks on.')
  await page.getByRole('button', { name: 'Add plot' }).click()
  await expect(page.getByRole('alert')).toContainText('The Notebook is closed.')
  await expect(title).toHaveValue('Masked ball')
  await page.reload()
  await expect(notes).toHaveValue('Masks on.', { timeout: 15000 })
  state.failPlot = false
  await page.getByRole('button', { name: 'Add plot' }).click()
  await expect(title).toHaveValue('')
  await expect(notes).toHaveValue('')
  await expect(page.getByRole('status').filter({ hasText: 'Plot added.' })).toBeVisible()
  await expect(title).toBeFocused()
  expect(sent.at(-1)).toEqual({ method: 'POST', path: '/api/reply-drafts', body: { title: 'Masked ball', notes: 'Masks on.', purpose: 'plotting', partnerId: 'p1' } })
})

test('"This is also" joins another person to this page, and Separate undoes it', async ({ page }) => {
  const state = { data: person() }
  const { sent } = await open(page, 'partner/p1', state)
  const select = page.getByLabel('This is also...')
  await expect(select).toBeVisible({ timeout: 15000 })
  // Cedar is already part of birch, so birch is what gets joined.
  await select.selectOption({ label: '@cedar' })
  state.data = person({ blogs: [blog('p1', 'ash'), blog('p2', 'birch'), blog('p3', 'cedar')] })
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Separate @birch' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Separate @ash' })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Joined @cedar.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Their blogs' })).toBeFocused()
  expect(sent.at(-1)).toEqual({ method: 'PATCH', path: '/api/partners/p2', body: { sameAs: 'p1' } })
  state.data = person()
  await page.getByRole('button', { name: 'Separate @birch' }).click()
  await expect(page.getByRole('button', { name: 'Separate @birch' })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Separated @birch.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Their blogs' })).toBeFocused()
  expect(sent.at(-1)).toEqual({ method: 'PATCH', path: '/api/partners/p2', body: { sameAs: null } })
})

test('separating the blog in the address stays with the person', async ({ page }) => {
  const state = { data: person({ blogs: [blog('p1', 'ash'), blog('p2', 'birch')] }) }
  await open(page, 'dashboard', state)
  await page.route('**/api/partners/p2', route => route.fulfill({ json: route.request().method() === 'PATCH' ? {} : state.data }))
  await page.goto('/#partner/p2')
  const separate = page.getByRole('button', { name: 'Separate @birch' })
  await expect(separate).toBeVisible({ timeout: 15000 })
  state.data = person()
  await separate.click()
  await expect(page).toHaveURL(/#partner\/p1$/)
  await expect(page.getByRole('status').filter({ hasText: 'Separated @birch.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Their blogs' })).toBeFocused()
})

test('Home links to the partner page from the partner filter and from Details', async ({ page }) => {
  await open(page, 'dashboard', { data: person() })
  await expect(page.getByRole('link', { name: 'Everything with @ash' })).toHaveCount(0)
  await page.getByRole('button', { name: /Show thread details/ }).click({ timeout: 15000 })
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Everything with @ash' })).toHaveAttribute('href', '#partner/p1')
  await page.getByRole('dialog').getByRole('link', { name: 'Everything with @ash' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '@ash' })).toBeVisible()
  await page.goBack()
  await page.getByRole('group', { name: 'Filter by partner blog' }).getByRole('button', { name: /@ash/ }).click()
  await page.getByRole('link', { name: 'Everything with @ash' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '@ash' })).toBeVisible()
})
