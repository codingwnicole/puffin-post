// Checks for the pre-redesign frontend fixes (docs/frontend-architecture.md).
import { expect, test } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173'
test.use({ baseURL: APP })

async function signedIn(browser: import('@playwright/test').Browser, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ baseURL: APP, viewport, extraHTTPHeaders: { 'cf-connecting-ip': '10.7.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), origin: APP } })
  const page = await ctx.newPage()
  await page.goto('/#inbox')
  await createSignedInUser(page)
  return { ctx, page }
}

test('empty inbox offers the add-thread form; a filter with no matches keeps its filters', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.goto('/#inbox'); await page.reload()
  await expect(page.locator('.onboarding')).toBeVisible()
  // The hero link opens the add-thread panel (it is shown via :target); it used to point at nothing.
  await page.getByRole('link', { name: '+ Add a thread' }).click()
  await expect(page.locator('#quick-add').getByLabel(/Thread title/)).toBeVisible()
  await page.goto('/#inbox?status=their_turn'); await page.reload()
  await expect(page.getByRole('heading', { name: 'No threads match these filters' })).toBeVisible()
  await expect(page.locator('.filter-bar select').first()).toHaveValue('their_turn')
  await page.getByRole('button', { name: 'Show all threads' }).click()
  await expect(page.locator('.onboarding')).toBeVisible()
  await ctx.close()
})

test('card editor asks before Escape throws away edits, and keeps focus inside', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.request.post('/api/characters', { data: { name: 'Wren' } })
  await page.goto('/#characters'); await page.reload()
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  const opener = page.locator('.tcard-tile').first().getByRole('button', { name: 'Make a card' })
  await opener.click()
  const editor = page.getByRole('dialog')
  await expect(editor).toBeVisible()
  expect(await editor.evaluate(el => el.contains(document.activeElement))).toBe(true)

  // Unchanged card: Escape closes straight away and focus returns to the opener.
  await page.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect(opener).toBeFocused()

  // Changed card: Escape asks; dismissing the question keeps the editor and the text.
  await opener.click()
  await editor.getByLabel('Quote').fill('Unsaved words')
  await page.keyboard.press('Escape')
  await page.locator('dialog:has(#confirm-dialog-title)').getByRole('button', { name: 'Cancel' }).click()
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Quote')).toHaveValue('Unsaved words')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(editor).toBeHidden()
  await ctx.close()
})

test('command menu keeps Tab inside and returns focus on close', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.goto('/#inbox'); await page.reload()
  const hint = page.locator('.rd-side .rd-search')
  await hint.click()
  const menu = page.getByRole('dialog', { name: 'Command menu' })
  await expect(menu.locator('input')).toBeFocused()
  await page.keyboard.press('Tab')
  expect(await menu.evaluate(el => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(hint).toBeFocused()
  await ctx.close()
})

test('the phone quick note is saved to the Notebook on Enter', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser, { width: 390, height: 844 })
  await page.goto('/#inbox'); await page.reload()
  await page.locator('.rd-more-toggle').click()
  const note = page.locator('.rd-more-sheet .rd-sheet-note')
  await note.fill('Ask Ash about the heist')
  await note.press('Enter')
  await expect(page.locator('.rd-sheet-notice')).toHaveText('Saved to your Notebook')
  await expect(note).toHaveValue('')
  const drafts = await (await page.request.get('/api/reply-drafts')).json() as { title: string; purpose: string }[]
  expect(drafts.some(draft => draft.title === 'Ask Ash about the heist' && draft.purpose === 'note')).toBe(true)
  await ctx.close()
})

test('command menu arrows run through threads and characters, not only pages', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.request.post('/api/characters', { data: { name: 'Settling Wren' } })
  await page.goto('/#dashboard'); await page.reload()
  await page.locator('.rd-side .rd-search').click()
  const menu = page.getByRole('dialog', { name: 'Command menu' })
  const input = menu.getByRole('combobox')
  await input.fill('settling')
  await expect(menu.getByRole('option', { name: 'Settling Wren', selected: true })).toBeVisible()
  await input.fill('sett')
  await expect(menu.getByRole('option')).toHaveText(['Settings', 'Settling Wren'])
  await input.press('ArrowDown')
  await expect(menu.getByRole('option', { selected: true })).toHaveText('Settling Wren')
  await input.press('Enter')
  await expect(page).toHaveURL(/#character\//)

  // Tools are found by what they do, wherever they live.
  await page.locator('.rd-side .rd-search').click()
  for (const [words, target] of [['focus', 'Focus timer'], ['prompt', 'Writing tools'], ['dice', 'Writing tools']]) {
    await input.fill(words)
    await expect(menu.getByRole('option').first()).toContainText(target)
  }
  await ctx.close()
})

test('word count and case converter keep separate text', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.goto('/#tools'); await page.reload()
  await page.getByLabel('Word count draft').fill('one two three')
  await expect(page.getByLabel('Case converter draft')).toHaveValue('')
  await page.getByLabel('Case converter draft').fill('LOUD WORDS')
  await expect(page.locator('.tool-output', { hasText: 'Loud words' })).toBeVisible()
  await expect(page.getByLabel('Word count draft')).toHaveValue('one two three')
  await ctx.close()
})

test('a character idea shows its stage once, in the same words as the form', async ({ browser }) => {
  const { ctx, page } = await signedIn(browser)
  await page.request.post('/api/character-planner', { data: { name: 'A tired harbour pilot', notes: '', state: 'idea' } })
  await page.goto('/#planner'); await page.reload()
  const card = page.locator('.planner-card', { hasText: 'A tired harbour pilot' })
  await expect(card.getByRole('heading', { level: 2 })).toBeVisible()
  await expect(card.getByText('Idea', { exact: true })).toHaveCount(1)
  await expect(page.getByText('Spark')).toHaveCount(0)
  const add = card.getByRole('button', { name: 'Add to characters' })
  expect(await add.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await ctx.close()
})
