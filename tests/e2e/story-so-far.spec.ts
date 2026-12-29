import { expect, test, type Page } from '@playwright/test'

// "Story so far": the line on the card, the block in the details drawer, and the Settings switch. API mocked.
const BASE = {
  id: 'b1', starterId: 's1', title: 'The Marchetti wedding', characterId: 'c1', characterName: 'Ines Vale', partnerLabel: 'ash-and-ledger.tumblr.com',
  partnerId: null, status: 'your_turn', statusManualOverrideAt: null, notes: '', rootPostId: '1', rootBlogId: 'foxglove-court.tumblr.com', latestPostId: '23', lastPoster: 'ash-and-ledger',
  description: '', lastActivityAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), latestReplyExcerpt: '"In theory," Corin said.', partnerMuses: ['Corin Ashby'], userRecap: '', nextCheckAt: null,
  groupName: null, archivedAt: null, starterArchived: 0, refreshError: null, iconObjectKey: null,
  summariesOn: 1, summaryCard: 'Corin and Ines ride toward the chapel to stop Dario from burning the marriage contract before midnight.',
  summaryBody: 'Ines and Corin were hired by opposite sides of the same wedding. Corin stopped the poisoned toast by falling on the table.\n\nNow: They have one horse and less than an hour.\n\nStill open:\n- Will they reach the chapel before midnight?',
  summaryEditedAt: null, summaryPostAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), summaryGaps: 0, summaryOff: 0, summaryBehind: 0, summaryFailed: 0,
}
type Row = Record<string, unknown>
const EMPTY = { summaryCard: null, summaryBody: null, summaryPostAt: null }

const RECAP = { posts: 23, gaps: false, opening: { blog: 'foxglove-court.tumblr.com', text: 'The bells had not stopped since noon.' },
  latest: [{ blog: 'foxglove-court.tumblr.com', text: 'Ines held out the reins.\n"Can you ride?"' }, { blog: 'ash-and-ledger.tumblr.com', text: '"In theory," Corin said.' }] }

async function open(page: Page, overrides: Row = {}, reply?: (method: string, body: Row, row: Row) => { status?: number; json: unknown }, recap: () => { status?: number; json: unknown } = () => ({ json: RECAP })) {
  let row: Row = { ...BASE, ...overrides }
  const calls: { method: string; body: Row }[] = []
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname, method = route.request().method()
    if (path === '/api/branches/b1/summary') {
      const body = (route.request().postDataJSON() ?? {}) as Row
      calls.push({ method, body })
      const answer = reply?.(method, body, row) ?? { json: method === 'PUT' ? { ...row, summaryCard: body.card, summaryBody: body.body, summaryEditedAt: new Date().toISOString(), summaryBehind: 0 } : method === 'DELETE' ? { ...row, ...EMPTY, summaryOff: 1, summaryEditedAt: null } : { ...row, summaryCard: 'Written now.', summaryBody: 'Written now, in full.', summaryOff: 0, summaryBehind: 0, summaryEditedAt: null } }
      if (!answer.status) row = answer.json as Row
      return route.fulfill(answer)
    }
    let body: unknown = []
    if (path === '/api/branches/b1/recap') return route.fulfill(recap())
    if (path === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (path === '/api/inbox') body = { branches: [row], yourTurnCount: 1, overdueDraftCount: 0, dueSoonCount: 0 }
    else if (path === '/api/starters/options') body = { characters: [{ id: 'c1', name: 'Ines Vale' }], partners: [], groups: [] }
    else if (path === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
  await page.goto('/#dashboard')
  await expect(page.getByRole('button', { name: /Show thread details/ })).toBeVisible({ timeout: 15000 })
  return { calls, drawer: async () => { await page.getByRole('button', { name: /Show thread details/ }).click(); return page.getByRole('dialog', { name: 'The Marchetti wedding' }) } }
}

test('the card has a short line and the drawer has the full story, whose turn it is and why', async ({ page }) => {
  const { drawer } = await open(page)
  const line = page.locator('.rd-story-line')
  await expect(line).toContainText('Corin and Ines ride toward the chapel')
  await expect(line).toContainText('Written by AI')
  const details = await drawer(), story = details.getByRole('region', { name: 'Story so far' })
  await expect(story).toContainText('Will they reach the chapel before midnight?')
  await expect(details.getByRole('region', { name: 'Recap' })).toContainText('Your turn. ash-and-ledger posted last, 3 days ago.')
  await expect(story).toContainText('It can miss things or get them wrong')
})

test('without AI: the recap quotes the thread, and the card shows only the writer\'s own note', async ({ page }) => {
  let asked = 0
  const { drawer } = await open(page, { ...EMPTY, summariesOn: 0, userRecap: 'Ines still has the forged contract.' }, undefined, () => { asked += 1; return { json: RECAP } })
  await expect(page.locator('.rd-story-line')).toContainText('Your note')
  await expect(page.locator('.rd-story-line')).toContainText('Ines still has the forged contract.')
  const details = await drawer(), recap = details.getByRole('region', { name: 'Recap' })
  await expect(recap).toContainText('Opened by foxglove-court')
  await expect(recap).toContainText('Last from ash-and-ledger')
  await expect(recap).toContainText('23 posts so far. Quoted from Tumblr, not written by AI.')
  await expect(details.getByRole('region', { name: 'Story so far' })).toHaveCount(0)
  await expect(details.getByLabel('Story so far, in your words')).toHaveValue('Ines still has the forged contract.')
  await page.keyboard.press('Escape')
  await drawer()
  await expect(recap).toContainText('23 posts so far')
  expect(asked).toBe(1)
  // Post text stays off the device.
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('bells had not stopped')
})

test('the recap says when posts are missing, and can be tried again after a failure', async ({ page }) => {
  let fail = true
  const { drawer } = await open(page, { ...EMPTY, summariesOn: 0 }, undefined, () => fail ? { status: 503, json: { error: 'Tumblr is asking us to slow down. Try again in a few minutes.' } } : { json: { ...RECAP, gaps: true } })
  const recap = (await drawer()).getByRole('region', { name: 'Recap' })
  await expect(recap.getByRole('alert')).toContainText('slow down')
  await expect(recap).toContainText('Your turn.')
  fail = false
  await recap.getByRole('button', { name: 'Try again' }).click()
  await expect(recap).toContainText('At least 23 posts so far. Some couldn\'t be read')
})

test('a thread added by hand asks Tumblr for nothing', async ({ page }) => {
  let asked = 0
  const { drawer } = await open(page, { ...EMPTY, summariesOn: 0, rootBlogId: 'manual' }, undefined, () => { asked += 1; return { json: RECAP } })
  await expect((await drawer()).getByRole('region', { name: 'Recap' })).toContainText('Your turn.')
  expect(asked).toBe(0)
})

test('nothing shows when summaries are off and there is no text', async ({ page }) => {
  const { drawer } = await open(page, { ...EMPTY, summariesOn: 0 })
  await expect(page.locator('.rd-story-line')).toHaveCount(0)
  await expect((await drawer()).getByRole('region', { name: 'Story so far' })).toHaveCount(0)
})

test('an edit locks the summary, and a new post is offered instead of written over it', async ({ page }) => {
  const { calls, drawer } = await open(page)
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Edit' }).click()
  await expect(story.getByLabel('Line on the card')).toBeFocused()
  await story.getByLabel('Line on the card').fill('My own line.')
  await story.getByRole('button', { name: 'Save' }).click()
  await expect(story).toContainText("You edited this, so automatic updates won't change it.")
  await expect(page.locator('.rd-story-line')).toContainText('My own line.')
  expect(calls).toEqual([{ method: 'PUT', body: { card: 'My own line.', body: BASE.summaryBody } }])
})

test('cancelling an edit asks before dropping what was typed, and puts focus back', async ({ page }) => {
  const { calls, drawer } = await open(page)
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Edit' }).click()
  await story.getByLabel('Full summary').fill('Typed something')
  await story.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('dialog', { name: 'Discard your changes' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(story.getByLabel('Full summary')).toHaveValue('Typed something')
  await story.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(story.getByRole('button', { name: 'Edit' })).toBeFocused()
  await expect(story).toContainText('Ines and Corin were hired')
  expect(calls).toEqual([])
})

test('a new post since the edit asks before it touches the writer\'s words', async ({ page }) => {
  const { calls, drawer } = await open(page, { summaryEditedAt: new Date().toISOString(), summaryBehind: 1 })
  await expect(page.locator('.rd-story-line')).toContainText('New post since your edit')
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Add the new post' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(calls).toEqual([])
  await story.getByRole('button', { name: 'Add the new post' }).click()
  await page.getByRole('button', { name: 'Rewrite summary' }).click()
  await expect(story).toContainText('Written now, in full.')
  expect(calls).toEqual([{ method: 'POST', body: { fresh: false } }])
})

test('an unsaved edit survives a failed save and a closed drawer', async ({ page }) => {
  const { drawer } = await open(page, {}, () => ({ status: 500, json: { error: 'Request failed' } }))
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Edit' }).click()
  await story.getByLabel('Full summary').fill('Half a thought')
  await story.getByRole('button', { name: 'Save' }).click()
  await expect(story.getByRole('alert')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(story).toBeHidden()
  await drawer()
  await expect(story.getByLabel('Full summary')).toHaveValue('Half a thought')
})

test('removing keeps it off for the thread until the writer asks again', async ({ page }) => {
  const { calls, drawer } = await open(page)
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('button', { name: 'Remove summary' }).click()
  await expect(story).toContainText('Off for this thread.')
  await expect(page.locator('.rd-story-line')).toHaveCount(0)
  await story.getByRole('button', { name: 'Write a summary' }).click()
  await expect(story).toContainText('Written now, in full.')
  expect(calls.map(call => call.method)).toEqual(['DELETE', 'POST'])
})

test('gaps and failed updates are said plainly', async ({ page }) => {
  const { drawer } = await open(page, { summaryGaps: 1, summaryFailed: 1, summaryBehind: 1 })
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await expect(story).toContainText("Some posts couldn't be read")
  await expect(story).toContainText("The newest post isn't in here yet.")
  await expect(story).toContainText('The last try failed.')
})

test('phone: the edit form fits and its controls are big enough to tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { drawer } = await open(page)
  const story = (await drawer()).getByRole('region', { name: 'Story so far' })
  await story.getByRole('button', { name: 'Edit' }).click()
  for (const name of ['Save', 'Cancel']) expect((await story.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('Settings: off by default, says where the text goes, and each RP can opt out', async ({ page }) => {
  const puts: string[] = []
  let on = false
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname, method = route.request().method()
    if (method === 'PUT') { puts.push(`${path} ${route.request().postData()}`); if (path === '/api/settings/summaries') on = route.request().postDataJSON().on; return route.fulfill({ json: { available: true, on } }) }
    let body: unknown = []
    if (path === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (path === '/api/settings') body = { summaries: { available: true, on }, characters: [], connections: [], invites: [] }
    else if (path === '/api/rp-groups') body = [{ id: 'g1', name: 'Night market', summariesOff: 0, characterIds: [] }]
    else if (path === '/api/tumblr-activity/unread-count') body = { count: 0 }
    else if (path === '/api/notifications/preferences') return route.fulfill({ status: 500, json: { error: 'not mocked' } })
    return route.fulfill({ json: body })
  })
  await page.goto('/#settings')
  const block = page.getByRole('region', { name: 'Story so far' }), toggle = block.getByLabel('Use AI to write summaries of my threads')
  await expect(toggle).not.toBeChecked({ timeout: 15000 })
  for (const text of ['This feature uses AI.', 'off until you turn it on', "your partners' posts", "we don't train AI on anyone's writing", "Your partners haven't agreed to this"]) await expect(block).toContainText(text)
  await expect(block.getByRole('link', { name: 'Workers AI data policy' })).toHaveAttribute('href', /^https:\/\/developers\.cloudflare\.com\//)
  expect(puts).toEqual([])
  await toggle.click()
  await expect(toggle).toBeChecked()
  await block.getByLabel('Night market').click()
  await expect(block.getByLabel('Night market')).not.toBeChecked()
  expect(puts).toEqual(['/api/settings/summaries {"on":true}', '/api/rp-groups/g1/summaries {"on":false}'])
})
