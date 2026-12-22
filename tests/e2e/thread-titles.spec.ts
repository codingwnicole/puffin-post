import { expect, test, type Page } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

test.use({ baseURL: 'http://localhost:5173', extraHTTPHeaders: { origin: 'http://localhost:5173' } })

// Titles made from character names, on the real API. Only the review list is stubbed, because its rows come from before
// the feature and the app can no longer create one.
const post = async (page: Page, path: string, data: object) => (await page.request.post(`/api${path}`, { data })).json()

test('a thread added by hand is titled by its characters, and a missing name is one step to fix', async ({ page }) => {
  await createSignedInUser(page)
  await post(page, '/characters', { name: 'Felix' })
  await page.goto('/#quick-add')
  const form = page.getByRole('dialog', { name: 'Add a thread' })
  await form.getByLabel('Character', { exact: true }).selectOption({ label: 'Felix' })
  await expect(form.getByLabel(/Thread title/)).toHaveValue('Felix × ?')
  await form.getByLabel(/Writing partner/).fill('Sam')
  await expect(form.getByLabel(/Thread title/)).toHaveValue('Felix × Sam')
  await form.getByLabel(/Partner characters/).fill('June, Theo')
  await expect(form.getByLabel(/Thread title/)).toHaveValue('Felix × June × Theo')
  await form.getByRole('button', { name: 'Add thread', exact: true }).click()
  // Screen readers hear names joined with words.
  await expect(page.getByRole('heading', { level: 1, name: 'Felix, June and Theo' })).toBeVisible()

  await post(page, '/starters', { characterId: (await (await page.request.get('/api/characters')).json())[0].id })
  await page.goto('/#dashboard')
  const card = page.locator('.branch-card').filter({ hasText: 'Felix × ?' })
  await card.getByText('Name their character').click()
  await card.getByLabel("your partner's character").fill('Ines')
  await card.getByRole('button', { name: 'Save name' }).click()
  await expect(page.locator('.branch-title strong').filter({ hasText: 'Felix × Ines' })).toBeVisible()
})

test('typing a title keeps it, a rename then offers the new names, and clearing it goes back to them', async ({ page }) => {
  await createSignedInUser(page)
  const { id: characterId } = await post(page, '/characters', { name: 'Felix' })
  await post(page, '/starters', { characterId, partnerName: 'Sam', partnerMuses: ['June'] })
  await page.goto('/#dashboard')
  await page.getByRole('button', { name: /Show thread details: Felix and June/ }).click()
  const title = page.getByRole('dialog').getByLabel(/^Thread title/)
  await expect(title).toHaveValue('Felix × June')
  await title.fill('The rooftop one'); await title.blur()
  await expect(page.getByRole('dialog', { name: 'The rooftop one' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  await page.request.patch(`/api/characters/${characterId}`, { data: { name: 'Fox' } })
  await page.reload()
  const card = page.locator('.branch-card')
  await expect(card.getByText('The characters changed.')).toContainText('Fox × June')
  await card.getByRole('button', { name: 'Keep mine' }).click()
  await expect(card.getByText('The characters changed.')).toBeHidden()

  await page.getByRole('button', { name: /Show thread details/ }).click()
  await page.getByRole('dialog').getByLabel(/^Thread title/).fill('')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.branch-title strong').filter({ hasText: 'Fox × June' })).toBeVisible()
  await expect(page.getByText('The rooftop one')).toHaveCount(0)
})

test('older titles change only when picked, typed ones start unticked, and Undo sends the old titles back', async ({ page }) => {
  await createSignedInUser(page)
  const item = (id: string, current: string, proposed: string, extra = {}) => ({ id, current, proposed, sources: ['post'], handwritten: false, unnamed: [], ...extra })
  let items = [item('1', 'Felix × juneblog', 'Felix × June'), item('2', 'The long goodbye', 'Felix × Theo', { handwritten: true }), item('3', 'Felix × inkwell', 'Felix × @inkwell', { sources: ['blog'], unnamed: [{ branchId: 'b3', partner: '@inkwell' }] })]
  const all = items, sent: unknown[] = []
  await page.route('**/api/starters/titles', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { items } })
    const body = route.request().postDataJSON(); sent.push(body)
    items = body.restore ? all : items.filter(row => !(body.apply ?? body.keep).includes(row.id))
    return route.fulfill({ status: 204, body: '' })
  })
  await page.goto('/#thread-titles')
  await expect(page.getByRole('checkbox', { name: /Now: The long goodbye/ })).not.toBeChecked()
  await expect(page.getByText('@inkwell', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Change 2 titles' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'The long goodbye' })).toBeVisible()
  await expect(page.getByText('Felix × juneblog')).toBeHidden()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Felix × juneblog')).toBeVisible()
  await page.getByRole('button', { name: 'Keep all my current titles' }).click()
  await expect(page.getByRole('heading', { name: 'No titles to review' })).toBeVisible()
  expect(sent).toEqual([{ apply: ['1', '3'] }, { restore: [{ id: '1', title: 'Felix × juneblog' }, { id: '3', title: 'Felix × inkwell' }] }, { keep: ['1', '2', '3'] }])
})

test('a long title shows in full on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  await createSignedInUser(page)
  const { id: characterId } = await post(page, '/characters', { name: 'Maximiliana Featherstonehaugh-Cholmondeley' })
  await post(page, '/starters', { characterId, partnerName: 'Sam', partnerMuses: ['Bartholomew Winterbourne-Ashdown', 'Persephone Nightingale of the Marshes'.slice(0, 40)] })
  await page.goto('/#dashboard')
  const strong = page.locator('.branch-title strong')
  await expect(strong).toContainText('Persephone')
  expect(await strong.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
