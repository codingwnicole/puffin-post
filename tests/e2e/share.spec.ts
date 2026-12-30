// Public share: create a character, enable sharing, verify public page, embed, snippets, rotate, disable.
import { expect, test } from '@playwright/test'
import { createSignedInUser } from './auth-fixture'

const APP = 'http://localhost:5173'
test.use({ baseURL: APP })

test('share lifecycle: enable, public page, snippets, rotate, disable', async ({ browser }) => {
  // Authenticated context
  const ctx = await browser.newContext({ baseURL: APP, viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': '10.4.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), origin: APP } })
  const page = await ctx.newPage()
  await page.goto('/#inbox')
  await createSignedInUser(page)
  const { id } = await (await page.request.post('/api/characters', { data: { name: 'Sage Blackthorn' } })).json() as { id: string }
  await page.request.post('/api/starters', { data: { characterId: id, title: 'Midnight library', partnerName: 'Ivy' } })

  // Create a card for the character
  await page.request.put(`/api/characters/${id}/card`, { data: { theme: 'holo', nickname: 'Sage', age: '24', birthdate: 'Feb 12', quote: 'All stories find an ending.', song: '', artist: '', favoriteColor: '#7c5cbf', facts: ['Reads too much'], likes: 'rain', dislikes: 'silence', notes: '', playlistUrl: '', boardUrl: '', tracklist: [], symbol: 'none' } })

  // Open profile page and open Share panel
  await page.goto(`/#character/${id}`); await page.reload()
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog', { name: /Share Sage Blackthorn/ })
  await expect(dialog).toBeVisible()

  // Enable sharing with character card style (default)
  await dialog.getByLabel('Share this character publicly').click()
  // The toggle fires save() which creates the share; wait for the UI to show the settings
  await expect(dialog.getByText('Save settings')).toBeVisible()
  const legacyMoodboard = dialog.getByRole('checkbox', { name: 'Show moodboard' })
  await expect(legacyMoodboard).toBeEnabled()
  await expect(legacyMoodboard).toBeChecked()
  await legacyMoodboard.uncheck()
  const savedSettings = page.waitForResponse(response => response.url().endsWith('/share') && response.request().method() === 'PUT')
  await dialog.getByRole('button', { name: 'Save settings' }).click()
  expect((await savedSettings).status()).toBe(200)
  await expect(legacyMoodboard).not.toBeChecked()
  const legacyShare = await page.request.get(`/api/characters/${id}/share`)
  expect(await legacyShare.json()).toMatchObject({ showMoodboard: 0, moodboardManagedByProfile: false })


  // Should now show snippets
  await expect(dialog.getByText('Embed snippets')).toBeVisible()

  // Extract slug from the link snippet
  const linkInput = dialog.locator('.share-snippet input').first()
  const shareUrl = await linkInput.inputValue()
  expect(shareUrl).toContain('/c/')
  const slug = shareUrl.split('/c/')[1]
  expect(slug.length).toBeGreaterThan(0)

  // Assert preview upload happened (card.png exists)
  // The PNG preview uploads after the share is created; the panel shows it once the upload finishes.
  await expect(dialog.getByRole('img', { name: /public preview image/ })).toBeVisible({ timeout: 10000 })
  const previewResponse = await page.request.get(`/c/${slug}/card.png`)
  expect(previewResponse.status()).toBe(200)
  expect(previewResponse.headers()['content-type']).toBe('image/png')

  // Open public page in a fresh context WITHOUT cookies
  const publicCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const publicPage = await publicCtx.newPage()
  const response = await publicPage.goto(`${APP}/c/${slug}`)
  expect(response!.status()).toBe(200)
  // X-Robots-Tag should be noindex (indexable defaults to false)
  expect(response!.headers()['x-robots-tag']).toContain('noindex')
  // Name visible
  await expect(publicPage.locator('h1')).toHaveText('Sage')
  // Stats are no longer a share option: they show whenever the card has them (SharePanel always saves showStats).
  // Screenshot at 1280
  await publicPage.screenshot({ path: 'test-results/share-public-1280.png' })
  // Screenshot at 375
  await publicPage.setViewportSize({ width: 375, height: 812 })
  await publicPage.screenshot({ path: 'test-results/share-public-375.png', fullPage: true })
  await publicCtx.close()

  // Stats show on the public page (there is no longer a toggle for them)
  const publicCtx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const publicPage2 = await publicCtx2.newPage()
  await publicPage2.goto(`${APP}/c/${slug}`)
  await expect(publicPage2.locator('body')).toContainText('Thread Stats')
  await publicCtx2.close()

  // Switch to simple style
  await dialog.getByLabel('Simple card (icon, name, stats)').check()
  await dialog.getByRole('button', { name: 'Save settings' }).click()
  await page.waitForTimeout(500)
  const publicCtx3 = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const publicPage3 = await publicCtx3.newPage()
  await publicPage3.goto(`${APP}/c/${slug}`)
  // Simple card renders — portrait circle, no SVG card
  await expect(publicPage3.locator('h1')).toHaveText('Sage')
  await expect(publicPage3.locator('svg[data-side=front]')).toHaveCount(0)
  await publicCtx3.close()

  // Copy snippets: each field value contains the slug
  const snippetInputs = dialog.locator('.share-snippet input')
  const snippetCount = await snippetInputs.count()
  expect(snippetCount).toBe(5)
  for (let i = 0; i < snippetCount; i++) {
    const value = await snippetInputs.nth(i).inputValue()
    expect(value).toContain(slug)
  }

  // Embed at 340×480
  const embedCtx = await browser.newContext({ viewport: { width: 340, height: 480 } })
  const embedPage = await embedCtx.newPage()
  // Switch back to card style so we can test the card embed
  await dialog.getByLabel('Character card').check()
  await dialog.getByRole('button', { name: 'Save settings' }).click()
  await page.waitForTimeout(500)
  // Re-read slug in case it changed
  const updatedSlug = (await linkInput.inputValue()).split('/c/')[1]
  await embedPage.goto(`${APP}/c/${updatedSlug}/embed`)
  await embedPage.screenshot({ path: 'test-results/share-embed-340x480.png' })
  await embedCtx.close()

  // New link → old slug 404
  const oldSlug = updatedSlug
  await dialog.getByRole('button', { name: 'New link' }).click()
  await page.getByRole('button', { name: 'Make new link', exact: true }).click()
  await page.waitForTimeout(500)
  const newShareUrl = await linkInput.inputValue()
  const newSlug = newShareUrl.split('/c/')[1]
  expect(newSlug).not.toBe(oldSlug)
  const oldResponse = await page.request.get(`/c/${oldSlug}`)
  expect(oldResponse.status()).toBe(404)

  // Turn sharing off → 404
  await dialog.getByLabel('Share this character publicly').click()
  await page.getByRole('button', { name: 'Turn off sharing', exact: true }).click()
  await page.waitForTimeout(500)
  const offResponse = await page.request.get(`/c/${newSlug}`)
  expect(offResponse.status()).toBe(404)

  await ctx.close()
})

test('a mini site: front door, sub-pages by keyboard, folded pieces', async ({ page, browser }) => {
  await page.goto('/#inbox')
  await createSignedInUser(page)
  const headers = { origin: APP }
  const { id } = await (await page.request.post('/api/characters', { headers, data: { name: 'Sage Blackthorn' } })).json() as { id: string }
  const note = (blockId: string, text: string, more = {}) => ({ id: blockId, title: '', width: 'full', kind: 'note', text, ...more })
  const site = { look: 'cottage', door: 'come in', pages: [
    { id: 'aaaaaa', name: 'home', blocks: [note('aaaaa1', 'Hello there'), note('aaaaa2', 'Be kind to each other', { title: 'House rules', fold: 'closed' })] },
    { id: 'bbbbbb', name: 'cast', blocks: [] },
    { id: 'cccccc', name: 'Ines', under: 'bbbbbb', blocks: [note('cccc01', 'Keeps bees')] },
    { id: 'dddddd', name: 'Bea', under: 'bbbbbb', blocks: [note('dddd01', 'Keeps secrets')] },
  ] }
  expect((await page.request.put(`/api/character-profiles/${id}/draft`, { headers, data: { site } })).status()).toBe(200)
  const { url } = await (await page.request.post(`/api/character-profiles/${id}/publish`, { headers })).json() as { url: string }

  const visitor = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage()
  await visitor.goto(APP + new URL(url).pathname)
  await expect(visitor.getByRole('navigation')).toHaveCount(0)
  await visitor.getByRole('link', { name: 'come in' }).click()
  await expect(visitor.getByText('Hello there')).toBeVisible()

  const rules = visitor.getByText('Be kind to each other')
  await expect(rules).toBeHidden()
  await visitor.emulateMedia({ media: 'print' })
  await expect(rules).toBeVisible()
  await visitor.emulateMedia({ media: 'screen' })
  await visitor.getByText('House rules').click()
  await expect(rules).toBeVisible()

  const menu = visitor.getByRole('navigation', { name: 'Pages' }), cast = menu.locator('summary')
  await cast.focus()
  await visitor.keyboard.press('Enter')
  await expect(menu.getByRole('link', { name: 'Ines' })).toBeInViewport({ ratio: 1 })
  await visitor.keyboard.press('Escape')
  await expect(menu.getByRole('link', { name: 'Ines' })).toBeHidden()
  await expect(cast).toBeFocused()
  await visitor.keyboard.press('Enter')
  await visitor.keyboard.press('Tab')
  await visitor.keyboard.press('Enter')
  await expect(visitor.getByText('Keeps bees')).toBeInViewport() // on a phone an inner page leaves out the pictures at the top
  await expect(visitor.getByRole('navigation', { name: 'cast' }).getByRole('link', { name: 'Ines' })).toHaveAttribute('aria-current', 'page')
})

test('the character page and the share panel lead to the mini site', async ({ page }) => {
  await createSignedInUser(page)
  const headers = { origin: APP }
  const { id } = await (await page.request.post('/api/characters', { headers, data: { name: 'Sage Blackthorn' } })).json() as { id: string }
  const actions = page.locator('.profile-actions'), panel = page.getByRole('dialog', { name: /Share Sage Blackthorn/ })
  const reopen = async () => { await page.goto(`/#character/${id}`); await page.reload(); await expect(page.getByRole('heading', { level: 1, name: 'Sage Blackthorn' })).toBeVisible() }

  // Both views of the Characters page lead there too; Cards has no link to the character's own page.
  await page.goto('/#characters')
  for (const view of ['Details', 'Cards']) {
    await page.getByRole('button', { name: view, exact: true }).click()
    await expect(page.locator('#main-content').getByRole('link', { name: 'Mini site' })).toHaveAttribute('href', `#mini-site/${id}`)
  }

  await reopen()
  await actions.getByRole('link', { name: 'Make a mini site' }).click()
  await expect(page).toHaveURL(new RegExp(`#mini-site/${id}$`))

  await reopen()
  await actions.getByRole('button', { name: 'Share' }).click()
  await expect(panel.getByRole('link', { name: 'Make a mini site' })).toHaveAttribute('href', `#mini-site/${id}`)
  await panel.getByLabel('Share this character publicly').click()
  await expect(panel.getByText('Anyone with this link can view the character page.')).toBeVisible()

  // Written but not published: there is one to edit, and the link doesn't open it yet.
  const site = { look: 'cottage', pages: [{ id: 'aaaaaa', name: 'home', blocks: [{ id: 'aaaaa1', title: '', width: 'full', kind: 'note', text: 'Hello there' }] }] }
  expect((await page.request.put(`/api/character-profiles/${id}/draft`, { headers, data: { site } })).status()).toBe(200)
  await reopen()
  await expect(actions.getByRole('link', { name: 'Edit mini site' })).toBeVisible()
  await actions.getByRole('button', { name: 'Share' }).click()
  await expect(panel.getByRole('link', { name: 'Edit mini site' })).toBeVisible()
  await expect(panel.getByText('Anyone with this link can view the character page.')).toBeVisible()

  expect((await page.request.post(`/api/character-profiles/${id}/publish`, { headers })).status()).toBe(200)
  await reopen()
  await actions.getByRole('button', { name: 'Share' }).click()
  const opens = panel.getByText('This link opens the mini site. Anyone with it can look around every page.')
  await expect(opens).toBeVisible()
  await panel.getByRole('button', { name: 'Save settings' }).click()
  await expect(panel.getByRole('button', { name: 'Save settings' })).toBeEnabled()
  await expect(opens).toBeVisible()

  // Card snippets still lead to the one link, and it opens the mini site.
  const snippets = panel.locator('.share-snippet input'), url = await snippets.first().inputValue()
  expect(url).toMatch(/\/c\/[^/]+$/)
  for (const snippet of await snippets.all()) expect(await snippet.inputValue()).toContain(url)
  expect(await (await page.request.get(APP + new URL(url).pathname)).text()).toContain('Hello there')

  await panel.getByLabel('Share this character publicly').click()
  await expect(page.getByText('The share link and every page of the mini site will stop working.')).toBeVisible()
  await page.getByRole('button', { name: 'Turn off sharing', exact: true }).click()
  await expect(panel.getByLabel('Share this character publicly')).not.toBeChecked()
  expect((await page.request.get(`${APP}${new URL(url).pathname}/p/aaaaaa`)).status()).toBe(404)
  // Shared again, only the card is out there until the site is published again.
  await panel.getByLabel('Share this character publicly').click()
  await expect(panel.getByText('Anyone with this link can view the character page.')).toBeVisible()
})
