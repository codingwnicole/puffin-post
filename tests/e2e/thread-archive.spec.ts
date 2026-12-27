import { expect, test } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173'
test.use({ baseURL: APP })

test('a tracked scene can be archived, found after refresh, and restored without changing its identity', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: APP, viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': '10.12.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), origin: APP } })
  const page = await ctx.newPage()
  await page.goto('/#inbox')
  await createSignedInUser(page)
  await page.reload()
  const character = await (await page.request.post('/api/characters', { data: { name: 'Wren' } })).json() as { id: string }
  const created = await page.request.post('/api/starters', { data: { characterId: character.id, title: 'A station after midnight', description: 'Two old friends meet at the last train.', partnerName: 'Rowan' } })
  expect(created.status()).toBe(201)
  const starter = await created.json() as { id: string }
  const originalInbox = await (await page.request.get('/api/inbox')).json() as { branches: Array<{ id: string; starterId: string }> }
  const originalBranch = originalInbox.branches.find(branch => branch.starterId === starter.id)
  expect(originalBranch).toBeDefined()
  const originalId = originalBranch!.id

  // Already on #inbox, so goto alone would keep the empty list loaded before the starter existed.
  await page.reload()
  const card = page.locator('.branch-card').first()
  await card.getByRole('button', { name: 'Show thread details' }).click()
  await expect(card.getByRole('button', { name: 'Hide thread details' })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Thread details & archive settings' })).toBeVisible()
  await card.getByRole('link', { name: 'Thread details & archive settings' }).click()
  await expect(page.getByRole('button', { name: 'Archive thread' })).toBeVisible()
  await page.getByRole('button', { name: 'Archive thread' }).click()
  await expect(page.getByText('This thread is archived.')).toBeVisible()

  await page.goto('/#inbox?archivedOnly=true')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Archive', exact: true })).toHaveValue('archived')
  const archived = page.locator('.branch-card').first()
  await expect(archived.getByText('Archived thread')).toBeVisible()
  const archivedToggle = archived.getByRole('button', { name: /thread details/ })
  if (await archivedToggle.getAttribute('aria-expanded') === 'false') await archivedToggle.click()
  await expect(archived.getByRole('link', { name: 'Thread details & archive settings' })).toBeVisible()
  await archived.getByRole('link', { name: 'Thread details & archive settings' }).click()
  // The page header's button; an expanded card has its own.
  // The button flips optimistically, so wait for the server before leaving the page.
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/restore') && response.ok()),
    page.getByRole('button', { name: 'Restore thread' }).first().click(),
  ])
  await page.goto('/#inbox')
  await expect(page.locator('.branch-card')).toHaveCount(1)
  const restored = await (await page.request.get('/api/inbox')).json() as { branches: Array<{ id: string }> }
  expect(restored.branches[0].id).toBe(originalId)
  await ctx.close()
})

test('a finished thread files under Finished threads, apart from archived, and restores', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: APP, viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': '10.13.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), origin: APP } })
  const page = await ctx.newPage()
  await page.goto('/#inbox')
  await createSignedInUser(page)
  const character = await (await page.request.post('/api/characters', { data: { name: 'Wren' } })).json() as { id: string }
  const starter = await (await page.request.post('/api/starters', { data: { characterId: character.id, title: 'The last train', description: 'A goodbye.', partnerName: 'Rowan' } })).json() as { id: string }
  await page.goto(`/#starter/${starter.id}`)
  await page.getByRole('button', { name: 'Mark finished' }).click()
  await expect(page.getByText('This thread is finished.')).toBeVisible()

  await page.goto('/#dashboard?archivedOnly=true')
  await page.reload()
  await expect(page.locator('.branch-card')).toHaveCount(0)
  await page.goto('/#dashboard?finishedOnly=true')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Finished threads' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Archive', exact: true })).toHaveValue('finished')
  await expect(page.locator('.branch-card').first().getByText('Finished thread')).toBeVisible()

  await page.goto(`/#starter/${starter.id}`)
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/restore') && response.ok()),
    page.getByRole('button', { name: 'Restore thread' }).first().click(),
  ])
  const inbox = await (await page.request.get('/api/inbox')).json() as { branches: Array<{ starterId: string }> }
  expect(inbox.branches.map(b => b.starterId)).toContain(starter.id)
  await ctx.close()
})
