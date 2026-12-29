// One person, several blogs: GET/PATCH /api/partners/:id.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })

type Page = { id: string; displayLabel: string; blogs: { id: string; blogIdentifier: string; displayLabel: string }[]; threads: { title: string }[]; plots: { title: string; notes: string }[] }
const page = async (id: string) => {
  const response = await fixture.request(`/api/partners/${id}`)
  expect(response.status).toBe(200)
  return await response.json() as Page
}
const join = (id: string, sameAs: string | null, tenant = 'a') => fixture.request(`/api/partners/${id}`, 'PATCH', { sameAs }, tenant)
const run = (sql: string, ...values: unknown[]) => fixture.env.DB.prepare(sql).bind(...values).run()
async function partner(label: string) {
  const response = await fixture.request('/api/partners', 'POST', { blogIdentifier: `${label}.tumblr.com`, displayLabel: label })
  return (await response.json() as { id: string }).id
}
async function thread(partnerId: string, title: string, set = '') {
  await run("INSERT INTO starters (id,workspace_id,character_id,title,description,source,root_post_id,root_blog_id) VALUES (?,'a','character-a',?,'','tumblr',?,'a.tumblr.com')", `s-${title}`, title, title)
  await run("INSERT INTO reply_branches (id,workspace_id,starter_id,partner_id,status,notes) VALUES (?,'a',?,?,'your_turn','')", `b-${title}`, `s-${title}`, partnerId)
  if (set === 'finished') await run("UPDATE starters SET archived=1, finished_at='2026-12-01T00:00:00.000Z' WHERE id=?", `s-${title}`)
  if (set === 'archived') await run("UPDATE reply_branches SET status='archived', archived_at='2026-12-01T00:00:00.000Z' WHERE id=?", `b-${title}`)
}
const plot = (partnerId: string, title: string, purpose = 'plotting') => fixture.request('/api/reply-drafts', 'POST', { title, notes: 'n', purpose, partnerId })
const titles = (items: { title: string }[]) => items.map(item => item.title).sort()

it('gathers active, finished and archived threads and open plots for one partner only', async () => {
  const ash = await partner('ash'), other = await partner('other')
  await thread(ash, 'now'); await thread(ash, 'done', 'finished'); await thread(ash, 'gone', 'archived'); await thread(other, 'elsewhere')
  await plot(ash, 'heist'); await plot(ash, 'reply idea', 'note'); await plot(other, 'not this one')
  const wrapped = await (await plot(ash, 'wrapped')).json() as { id: string }
  await fixture.request(`/api/reply-drafts/${wrapped.id}`, 'PATCH', { state: 'archived' })
  const result = await page(ash)
  expect(result).toMatchObject({ id: ash, displayLabel: 'ash', blogs: [{ id: ash, blogIdentifier: 'ash.tumblr.com', displayLabel: 'ash' }] })
  expect(titles(result.threads)).toEqual(['done', 'gone', 'now'])
  expect(result.plots).toEqual([{ id: expect.any(String), title: 'heist', notes: 'n' }])
})

it('joins blogs into one person, moves them together, and separates one again', async () => {
  const a = await partner('aaa'), b = await partner('bbb'), c = await partner('ccc')
  await thread(a, 'one'); await thread(b, 'two'); await thread(c, 'three')
  await plot(b, 'from b')
  const joined = await join(b, a)
  expect(joined.status).toBe(200)
  for (const id of [a, b]) {
    const result = await page(id)
    expect(result.id).toBe(a)
    expect(result.blogs.map(blog => blog.id)).toEqual([a, b])
    expect(titles(result.threads)).toEqual(['one', 'two'])
    expect(titles(result.plots)).toEqual(['from b'])
  }
  // A is the main blog of A and B; joining it to C takes B along.
  expect((await join(a, c)).status).toBe(200)
  const moved = await page(b)
  expect(moved.id).toBe(c)
  expect(moved.blogs.map(blog => blog.id)).toEqual([c, a, b])
  expect(titles(moved.threads)).toEqual(['one', 'three', 'two'])
  expect((await join(b, null)).status).toBe(200)
  expect((await page(b)).blogs.map(blog => blog.id)).toEqual([b])
  expect((await page(a)).blogs.map(blog => blog.id)).toEqual([c, a])
})

it('refuses to join a partner to itself, so no loop can form', async () => {
  const a = await partner('aaa'), b = await partner('bbb')
  expect((await join(a, a)).status).toBe(400)
  expect((await join(a, b)).status).toBe(200)
  expect((await join(b, a)).status).toBe(400)
  expect((await page(a)).blogs.map(blog => blog.id)).toEqual([b, a])
})

it('lets only one of two opposite joins at the same moment win', async () => {
  const a = await partner('aaa'), b = await partner('bbb')
  expect((await Promise.all([join(a, b), join(b, a)])).map(response => response.status).sort()).toEqual([200, 400])
  expect((await page(a)).blogs).toHaveLength(2)
})

it('keeps another account out', async () => {
  const a = await partner('aaa')
  expect((await fixture.request(`/api/partners/${a}`, 'GET', undefined, 'b')).status).toBe(404)
  expect((await join(a, null, 'b')).status).toBe(404)
  expect((await join(a, 'partner-b')).status).toBe(404)
  expect((await join('partner-b', a, 'b')).status).toBe(404)
})
