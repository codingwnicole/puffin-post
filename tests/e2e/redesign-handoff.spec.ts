import { expect, test, type Page } from '@playwright/test'

// 2026-12 redesign handoff: blank defaults, the Dashboard surfaces what is already known, the add flow remembers only
// the writer's own choices, and adding a shared-blog tag never removes an existing assignment.
const day = 86_400_000
const BRANCH = { id: 'b1', workspaceId: 'w1', starterId: 's1', partnerId: null, status: 'your_turn', notes: '', latestPostId: '9', lastPoster: null, lastRefreshAt: null, refreshError: null, statusManualOverrideAt: null, archivedAt: null, createdAt: '2026-11-01T00:00:00Z', nextCheckAt: null, title: 'Tumblr thread', description: '', characterId: 'c1', characterName: 'Ada', groupId: null, groupName: null, rpUnsortedReason: 'no_rps', iconObjectKey: null, source: 'tumblr', rootPostId: '1', rootBlogId: 'mine.tumblr.com', starterArchived: 0, partnerMuses: [] as string[] }

async function mock(page: Page, data: Record<string, unknown>, posts: { path: string; body: unknown }[] = []) {
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), method = route.request().method()
    if (method !== 'GET') { posts.push({ path: url.pathname, body: route.request().postDataJSON() }); return route.fulfill({ json: url.pathname === '/api/characters' ? { id: 'new1', name: 'x' } : { id: 'g-new' } }) }
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: { user: { id: 'u1' } } })
    if (url.pathname === '/api/tumblr-activity/unread-count') return route.fulfill({ json: { count: 0 } })
    const key = url.pathname.replace('/api', '')
    return route.fulfill({ json: key in data ? data[key] : [] })
  })
}
const EMPTY_INBOX = { branches: [], yourTurnCount: 0, overdueDraftCount: 0, dueSoonCount: 0 }

test('a fresh account shows a setup checklist and no prefilled data; the add flow suggests only blank or own values', async ({ page }) => {
  const posts: { path: string; body: unknown }[] = []
  const groups: unknown[] = []
  await mock(page, { '/inbox': EMPTY_INBOX, '/starters/options': { characters: [], partners: [], groups: [] }, '/connections': [], '/characters': [], '/rp-groups': groups }, posts)
  await page.goto('/#dashboard')
  const setup = page.getByRole('region', { name: 'Set up your desk' })
  await expect(setup).toContainText('0 of 5 done')
  await expect(setup.getByRole('link', { name: 'Connect Tumblr' })).toBeVisible()
  await expect(page.locator('.rd-cast')).toHaveCount(0)

  await page.goto('/#characters?add=1')
  const dialog = page.getByRole('dialog', { name: 'Add a character' })
  await expect(dialog.getByLabel('Name')).toHaveValue('')
  await dialog.getByLabel('Name').fill('Ada Quill')
  await dialog.getByRole('button', { name: 'Next' }).click()
  await expect(dialog.getByLabel(/^RP/)).toHaveValue('')
  await dialog.getByLabel('Or start a new RP').fill('Lantern Verse')
  await dialog.getByRole('button', { name: 'Next' }).click()
  await expect(dialog.getByRole('radio', { name: 'Terracotta' })).toBeChecked() // the first colour the writer hasn't used
  await dialog.getByRole('button', { name: 'Add Ada Quill' }).click()
  await expect(dialog).toHaveCount(0)
  expect(posts.map(post => post.path)).toEqual(['/api/characters', '/api/rp-groups', '/api/rp-groups/g-new/characters'])
  expect(posts[0].body).toEqual({ name: 'Ada Quill', color: '#B4583A', state: 'active' })
  // The next add remembers this writer's own last RP, and nothing else.
  groups.push({ id: 'g-new', name: 'Lantern Verse', characterIds: [] })
  expect(await page.evaluate(() => localStorage.getItem('rptb-last-add'))).toBe('{"groupId":"g-new"}')
})

test('the Dashboard shows cast, partner counts, excerpts and days waiting without opening Details', async ({ page }) => {
  const branches = [
    { ...BRANCH, lastActivityAt: new Date(Date.now() - 20 * day).toISOString(), partnerLabel: 'harbor.tumblr.com', partnerMuses: ['Bram'], latestReplyExcerpt: 'The lamp went out an hour ago.' },
    { ...BRANCH, id: 'b2', starterId: 's2', status: 'their_turn', lastActivityAt: new Date(Date.now() - 2 * day).toISOString(), partnerLabel: 'cove.tumblr.com', latestReplyExcerpt: null },
  ]
  await mock(page, { '/inbox': { branches, yourTurnCount: 1, overdueDraftCount: 0, dueSoonCount: 0 }, '/starters/options': { characters: [{ id: 'c1', name: 'Ada' }], partners: [], groups: [] }, '/connections': [], '/characters': [{ id: 'c1', name: 'Ada', color: '#2E7D78', iconObjectKey: null, threadCounts: { total: 2, mine: 1, theirs: 1 } }, { id: 'c2', name: 'Nobody Yet', color: null, iconObjectKey: null, threadCounts: { total: 0, mine: 0, theirs: 0 } }] })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/#dashboard')
  const cast = page.getByRole('group', { name: 'Filter by character' })
  await expect(cast.getByRole('button', { name: /Nobody Yet/ })).toContainText('No scenes yet') // 0-scene characters never vanish
  const owed = page.getByRole('region', { name: 'Replies you owe now' }).locator('article.branch-card')
  await expect(owed).toContainText('Ada × Bram')
  await expect(owed).toContainText('@harbor')
  await expect(owed.locator('.rd-excerpt')).toHaveText('The lamp went out an hour ago.')
  await expect(owed.locator('.rd-wait')).toContainText('20d · stale')
  await expect(page.locator('main')).not.toContainText('No scene summary yet')
  const partners = page.getByRole('group', { name: 'Filter by partner blog' })
  await partners.getByRole('button', { name: /@cove/ }).click()
  await expect(page.locator('article.branch-card')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Replies you owe now' })).toHaveCount(0)
})

test('adding a second character to a blog adds tags without removing the first assignment, and tags read as people typed them', async ({ page }) => {
  const posts: { path: string; body: unknown }[] = []
  const connections = [{ id: 'k1', status: 'active', blogs: ['shared.tumblr.com'], assignments: [
    { id: 'a1', characterId: 'c1', characterName: 'Ada', blogIdentifier: 'shared.tumblr.com', displayLabel: 'shared', characterTag: null },
  ] }]
  await mock(page, { '/connections': connections, '/starters/options': { characters: [{ id: 'c1', name: 'Ada' }, { id: 'c2', name: 'Bram Holt' }], partners: [] } }, posts)
  await page.goto('/#connections')
  await page.getByRole('combobox', { name: 'Character', exact: true }).selectOption('c2')
  await expect(page.getByText('Ada already writes here.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^Ada’s tag/ })).toHaveValue('ada')
  await page.getByRole('textbox', { name: /^Bram Holt’s tag/ }).fill('%E2%99%A1+bram')
  await expect(page.getByText('Saved as #♡ bram')).toBeVisible()
  await page.getByRole('button', { name: 'Assign blog' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Existing threads and history are unchanged.' })).toBeVisible()
  expect(posts.map(post => post.path)).toEqual(['/api/connections/k1/blogs', '/api/connections/k1/blogs'])
  expect(posts.map(post => (post.body as { characterId: string; characterTag: string }))).toEqual([
    expect.objectContaining({ characterId: 'c1', characterTag: 'ada' }),
    expect.objectContaining({ characterId: 'c2', characterTag: '♡ bram' }),
  ])
})

test('finishing Tumblr connect lands on Connections with what to do next, and a failed attempt says why', async ({ page }) => {
  await mock(page, { '/connections': [{ id: 'k1', status: 'active', blogs: ['mine.tumblr.com'], assignments: [] }], '/starters/options': { characters: [], partners: [] } })
  await page.goto('/#connections?connected=1')
  await expect(page.getByRole('heading', { name: 'Connected accounts' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Tumblr connected.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Add a character' })).toHaveAttribute('href', '#characters?add=1')
  expect(new URL(page.url()).hash).toBe('#connections')
  await page.goto('about:blank') // the callback redirect is a full page load
  await page.goto('/#connections?tumblr_error=403')
  await expect(page.getByRole('alert').filter({ hasText: 'different RP Thread Buddy account' })).toBeVisible()
})

test('planner fields show live progress and are sent with the idea', async ({ page }) => {
  const posts: { path: string; body: unknown }[] = []
  await mock(page, { '/character-planner': { plans: [], hasMore: false, nextCursor: null }, '/characters/archived': [] }, posts)
  await page.goto('/#planner')
  await page.getByRole('button', { name: 'New character idea' }).first().click()
  await expect(page.getByText('0 of 12 filled')).toBeVisible()
  await page.getByLabel('Working name').fill('Idea')
  await page.getByLabel('Species').fill('fae')
  await page.getByLabel('Backstory').fill('Raised by owls')
  await expect(page.getByText('3 of 12 filled')).toBeVisible()
  await page.getByRole('button', { name: 'Save to character ideas' }).click()
  await expect.poll(() => posts.find(post => post.path === '/api/character-planner')?.body).toMatchObject({ name: 'Idea', details: { species: 'fae', backstory: 'Raised by owls', role: '' } })
})

test('tag style changes the suggested tag and is remembered', async ({ page }) => {
  await mock(page, { '/characters': [], '/rp-groups': [], '/starters/options': { characters: [], partners: [], groups: [] }, '/connections': [{ id: 'k1', blogs: ['inkwell'], assignments: [] }] })
  await page.goto('/#characters?add=1')
  const dialog = page.getByRole('dialog', { name: 'Add a character' })
  await dialog.getByLabel('Name').fill('Ada Quill')
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByLabel('Tumblr blog').selectOption('inkwell')
  await expect(dialog.getByLabel('Their tag')).toHaveValue('ada quill')
  await dialog.getByLabel('Tag style').selectOption('heart')
  await expect(dialog.getByLabel('Their tag')).toHaveValue('♡ ada quill')
  expect(await page.evaluate(() => localStorage.getItem('rptb-tag-format'))).toBe('heart')
})

test('prompt deck draws general cards by default and the name generator honours its filters', async ({ page }) => {
  await mock(page, { '/characters': [] })
  await page.goto('/#tools')
  const deck = page.getByRole('region', { name: 'Prompt deck' })
  await deck.getByRole('button', { name: 'Draw a prompt' }).click()
  await expect(deck.locator('.rd-prompt')).not.toBeEmpty()
  await expect(deck.locator('.rd-prompt-warning')).toHaveCount(0)
  await expect(deck).toContainText(/\d+ prompts in this deck/)
  await deck.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('dialogue')
  await deck.getByRole('combobox', { name: 'Genre', exact: true }).selectOption('noir')
  // Combinations with nothing in them are disabled with a reason, never drawn into a dead end.
  await expect(deck.getByRole('combobox', { name: 'Characters', exact: true }).locator('option[value="3+"]')).toBeDisabled()
  await expect(deck.getByRole('combobox', { name: 'Characters', exact: true }).locator('option[value="3+"]')).toContainText('none with your other filters')
  await expect(deck.locator('figcaption')).toContainText('Noir')

  const names = page.getByRole('region', { name: 'Name generator' })
  await names.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('full')
  await names.getByRole('combobox', { name: 'Origin or style', exact: true }).selectOption('japanese')
  await names.getByRole('button', { name: 'Generate names' }).click()
  await expect(names.getByRole('list', { name: 'Generated names' }).getByRole('button').first()).toBeVisible()
  await names.getByRole('combobox', { name: 'Origin or style', exact: true }).selectOption('korean')
  await names.getByRole('combobox', { name: 'Era', exact: true }).selectOption('futuristic')
  await expect(names.getByRole('list', { name: 'Generated names' })).toContainText('works for futuristic')
  await names.getByRole('combobox', { name: 'Era', exact: true }).selectOption('')
  await names.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('first')
  await names.getByRole('combobox', { name: 'Origin or style', exact: true }).selectOption('ancient-greek')
  await expect(names.getByRole('combobox', { name: 'Kind', exact: true }).locator('option[value="last"]')).toBeDisabled()
  await expect(names).not.toContainText('No names match')
  await names.getByText('Name sources').click()
  await expect(names.getByRole('link', { name: /Lexicon of Greek Personal Names/ })).toBeVisible()
})
