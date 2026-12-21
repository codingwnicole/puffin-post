import { expect, test, type Page } from '@playwright/test'

const branch = { id:'b1',starterId:'s',title:'Rain on the docks',characterId:'c',characterName:'Writer',partnerLabel:'Friend',partnerId:null,status:'your_turn',notes:'',
  rootPostId:'111',rootBlogId:'writer.tumblr.com',latestPostId:null,lastPoster:null,starterArchived:0,archivedAt:null,refreshError:null }

async function mockInbox(page: Page) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ json:{ user:{ id:'u1',name:'Tester' } } })
    if (path === '/api/tumblr-activity/unread-count') return route.fulfill({ json:{ count:0 } })
    if (path === '/api/starters/options') return route.fulfill({ json:{ characters:[{ id:'c',name:'Writer' }],partners:[] } })
    if (path === '/api/inbox') return route.fulfill({ json:{ branches:[branch],yourTurnCount:1,overdueDraftCount:0,dueSoonCount:0 } })
    return route.fulfill({ json:[] })
  })
}

test('filters stay on screen, Clear filters wipes every filter in one click, and a filtered address restores them', async ({ page }) => {
  await mockInbox(page)
  await page.goto('/#inbox')
  const show = page.getByRole('combobox', { name:'Show', exact:true })
  const clear = page.getByRole('button', { name:'Clear filters' })
  await expect(show).toBeVisible()
  await expect(clear).toHaveCount(0)

  await show.selectOption('your_turn')
  await page.getByPlaceholder('Scene, character, partner').fill('docks')
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('status=your_turn')

  await clear.click()
  await expect(clear).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#dashboard')
  await expect(show).toHaveValue('')
  await expect(page.getByPlaceholder('Scene, character, partner')).toHaveValue('')

  await page.goto('/#inbox?status=their_turn'); await page.reload()
  await expect(show).toHaveValue('their_turn')
})

test('sort is labelled in plain words, defaults to waiting longest and is remembered', async ({ page }) => {
  await mockInbox(page)
  await page.goto('/#inbox')
  const sort = page.getByRole('combobox', { name:'Sort by', exact:true })
  await expect(sort).toHaveValue('waiting')
  await sort.selectOption('partner')
  await page.reload()
  await expect(sort).toHaveValue('partner')
})
