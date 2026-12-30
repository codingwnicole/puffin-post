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
  const show = page.getByRole('combobox', { name:'Turn', exact:true })
  const clear = page.getByRole('button', { name:'Clear filters' })
  await expect(show).toBeVisible()
  await expect(clear).toHaveCount(0)

  await show.selectOption('your_turn')
  await page.getByLabel('Search titles and names').fill('docks')
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('status=your_turn')

  await clear.click()
  await expect(clear).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#dashboard')
  await expect(show).toHaveValue('')
  await expect(page.getByLabel('Search titles and names')).toHaveValue('')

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

test('the Tag filter lists only chosen tags, and Choose tags changes the choice', async ({ page }) => {
  await mockInbox(page)
  const sent: unknown[] = []
  await page.route('**/api/tags', route => route.fulfill({ json:[{ id:'t1',displayLabel:'angst',inFilter:1 },{ id:'t2',displayLabel:'ooc',inFilter:0 }] }))
  await page.route('**/api/tags/filter', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ status:204 }) })
  await page.goto('/#inbox')
  const select = page.getByRole('combobox', { name:'Tag', exact:true })
  await expect(select.getByRole('option')).toHaveText(['All tags','angst'])

  const choose = page.getByRole('button', { name:'Choose tags' })
  await choose.click()
  const dialog = page.getByRole('dialog', { name:'Choose tags' })
  await expect(dialog.getByRole('checkbox', { name:'angst' })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name:'ooc' })).not.toBeChecked()

  await dialog.getByRole('button', { name:'Clear all' }).click()
  await dialog.getByRole('button', { name:'Save tags' }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toEqual([{ ids:[] }])
  await expect(select).toHaveCount(0)
  await expect(choose).toBeVisible()
})

test('a tag already in the address stays in the Tag filter though it is not chosen', async ({ page }) => {
  await mockInbox(page)
  await page.route('**/api/tags', route => route.fulfill({ json:[{ id:'t2',displayLabel:'ooc',inFilter:0 }] }))
  await page.goto('/#inbox?tagId=t2')
  await expect(page.getByRole('combobox', { name:'Tag', exact:true })).toHaveValue('t2')
})
