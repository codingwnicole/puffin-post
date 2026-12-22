import { expect, test } from '@playwright/test'

test('the dashboard reads missing previews once, and a refusal from Tumblr leaves the cards working', async ({ page }) => {
  const row = (n: number) => ({ id: `b${n}`, starterId: `s${n}`, title: `Thread ${n}`, characterId: 'c1', characterName: 'Ines Vale', partnerLabel: 'ash.tumblr.com', partnerId: null,
    status: 'your_turn', statusManualOverrideAt: null, notes: '', rootPostId: String(n), rootBlogId: 'fox.tumblr.com', latestPostId: `9${n}`, lastPoster: 'ash', description: `Premise ${n}`,
    lastActivityAt: new Date(Date.now() - n * 60_000).toISOString(), latestReplyExcerpt: null, previewDue: n === 0 ? 0 : 1, partnerMuses: [], userRecap: '', nextCheckAt: null,
    groupName: null, archivedAt: null, starterArchived: 0, refreshError: null, iconObjectKey: null })
  const asked: string[][] = []
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/branches/previews') {
      const { ids } = route.request().postDataJSON() as { ids: string[] }
      asked.push(ids)
      return asked.length === 1 ? route.fulfill({ json: { previews: Object.fromEntries(ids.map(id => [id, `Read just now ${id}.`])) } }) : route.fulfill({ status: 503, json: { error: 'Tumblr is asking us to slow down.' } })
    }
    const body = path === '/api/auth/session' ? { user: { id: 'u1' } } : path === '/api/inbox' ? { branches: Array.from({ length: 24 }, (_, n) => row(n)), yourTurnCount: 24, overdueDraftCount: 0, dueSoonCount: 0 }
      : path === '/api/starters/options' ? { characters: [], partners: [], groups: [] } : path === '/api/tumblr-activity/unread-count' ? { count: 0 } : []
    return route.fulfill({ json: body })
  })
  await page.goto('/#dashboard')
  await expect(page.getByText('Read just now b1.')).toBeVisible({ timeout: 15000 })
  await expect.poll(() => asked.map(ids => ids.length)).toEqual([20, 3])
  await expect(page.getByText('Premise 23')).toBeVisible()
  await expect(page.getByText('Premise 0', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(asked).toHaveLength(2)
})
