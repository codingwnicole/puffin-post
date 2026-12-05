import { expect, test } from '@playwright/test'

// Dec 2026 test report: with zero active threads, the archive must still be reachable, and a typed or
// command-menu #dashboard?… link must re-read its filters even when the Dashboard is already open.
test('archived threads stay reachable when no active threads remain', async ({ page }) => {
  const archived = { id: 'b1', starterId: 's1', title: 'Harbor at dusk', characterId: 'c1', characterName: 'Wren', partnerLabel: 'ash.tumblr.com', partnerId: null, status: 'their_turn', notes: '', rootPostId: '1', rootBlogId: 'manual', description: '', lastActivityAt: null, partnerMuses: [], userRecap: '', nextCheckAt: null, groupName: null, archivedAt: new Date().toISOString(), starterArchived: 1, refreshError: null, iconObjectKey: null }
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url())
    let body: unknown = []
    if (url.pathname === '/api/auth/session') body = { user: { id: 'u1' } }
    else if (url.pathname === '/api/inbox') body = { branches: url.searchParams.get('archivedOnly') === 'true' ? [archived] : [], yourTurnCount: 0, overdueDraftCount: 0, dueSoonCount: 0 }
    else if (url.pathname === '/api/starters/options') body = { characters: [{ id: 'c1', name: 'Wren' }], partners: [], groups: [] }
    else if (url.pathname === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
  await page.goto('/#dashboard')
  await page.getByRole('link', { name: 'Open your archived threads' }).click()
  await expect(page.getByRole('heading', { name: 'Archived threads', level: 1 })).toBeVisible()
  await expect(page.getByText('Harbor at dusk')).toBeVisible()
})
