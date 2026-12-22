import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'
import { runRefreshBatch } from '../../src/refresh/runner'

// Titles made from character names, through the real import, edit and sync code. Names are test data.
let fixture: Awaited<ReturnType<typeof trackingFixture>>
let sim: TumblrSim

beforeEach(async () => {
  fixture = await trackingFixture()
  sim = new TumblrSim()
  sim.account('a')
  for (const blog of ['juneblog', 'theoblog', 'manyblog']) sim.blog(blog)
  globalThis.fetch = sim.fetch as typeof fetch
  await fixture.env.DB.prepare("UPDATE characters SET name='Felix' WHERE id='character-a'").run()
}, 30_000)
afterEach(async () => { await fixture?.dispose() })

const call = async <T = any>(path: string, method = 'GET', body?: unknown, tenant = 'a') => {
  const response = await fixture.request(`/api${path}`, method, body, tenant)
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text}`)
  return (text ? JSON.parse(text) : null) as T
}
const add = (postId: string, extra: Record<string, unknown> = {}) => call<{ id: string; title: string; branch: { id: string } }>('/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(postId), ...extra })
const title = async (id: string) => (await call(`/starters/${id}`)).starter.title as string
const nameThem = (branchId: string, ...partnerMuses: string[]) => call(`/branches/${branchId}`, 'PATCH', { partnerMuses })
/** A thread started by the partner with nothing in it that names anyone. */
const plainThread = (blog: string, tags: string[] = []) => sim.start(blog, 'The rain had not stopped since noon.', tags)

it('titles a new thread from its header, and a new post never changes it', async () => {
  const root = sim.start('juneblog', 'who: Felix & June\nThe fog rolled in.')
  const thread = await add(root)
  expect(thread.title).toBe('Felix × June')
  sim.reply('theoblog', sim.reply('a', root, 'who: Felix & Someone Else\nFelix answers.'), 'Later.')
  await runRefreshBatch(fixture.env, new Date(sim.tick(60) * 1000), 60, { fetchBudget: 400, workspaceId: 'a', runId: 'one' })
  expect(await title(thread.id)).toBe('Felix × June')
})

it('falls back to the partner blog, then learns the character once the writer names them', async () => {
  const first = await add(plainThread('juneblog'))
  expect(first.title).toBe('Felix × @juneblog')
  await nameThem(first.branch.id, 'June')
  expect(await title(first.id)).toBe('Felix × June')
  const second = await add(plainThread('juneblog'))
  expect(second.title).toMatch(/^Felix × June — /)
  const row = await fixture.env.DB.prepare('SELECT partner_muses_source AS source FROM reply_branches WHERE id=?').bind(second.branch.id).first<{ source: string }>()
  expect(row?.source).toBe('learned')
  // Correcting the name the writer gave corrects what was filled in from it.
  await nameThem(first.branch.id, 'Juno')
  expect(await title(second.id)).toMatch(/^Felix × Juno — /)
  // The other account knows nothing about it.
  expect((await fixture.env.DB.prepare("SELECT COUNT(*) AS n FROM reply_branches WHERE workspace_id='b'").first<{ n: number }>())?.n).toBe(0)
})

it('asks instead of picking when a partner blog plays two characters', async () => {
  const [one, two] = [await add(plainThread('manyblog')), await add(plainThread('manyblog'))]
  await nameThem(one.branch.id, 'June'); await nameThem(two.branch.id, 'Theo')
  const three = await add(plainThread('manyblog'))
  expect(three.title).toBe('Felix × @manyblog')
  const branch = (await call('/inbox')).branches.find((row: { id: string }) => row.id === three.branch.id)
  expect(branch.nameIdeas.sort()).toEqual(['June', 'Theo'])
})

it('offers a weak clue but does not title with it', async () => {
  const thread = await add(sim.start('manyblog', 'with: June\nThe fog rolled in.'))
  expect(thread.title).toBe('Felix × @manyblog')
  const branch = (await call('/inbox')).branches[0]
  expect(branch.partnerMuses).toEqual([])
  expect(branch.nameIdeas).toEqual(['June'])
})

it('keeps a title the writer typed, and offers new names when the characters change', async () => {
  const thread = await add(sim.start('juneblog', 'who: Felix & June'), { title: 'The rooftop one' })
  await call('/characters/character-a', 'PATCH', { name: 'Felix Hart' })
  expect(await title(thread.id)).toBe('The rooftop one')
  const offer = async () => (await call('/inbox')).branches[0].titleOffer
  expect(await offer()).toBe('Felix Hart × June')
  await call('/starters/titles', 'POST', { keep: [thread.id] })
  expect(await offer()).toBeNull()
  await call('/starters/titles', 'POST', { apply: [thread.id] })
  expect(await title(thread.id)).toBe('Felix Hart × June')
})

it('a renamed character updates automatic titles only', async () => {
  const auto = await add(sim.start('juneblog', 'who: Felix & June')), mine = await add(sim.start('theoblog', 'who: Felix & Theo'))
  await call(`/starters/${mine.id}`, 'PATCH', { title: 'Mine' })
  await call('/characters/character-a', 'PATCH', { name: 'Fox' })
  expect(await title(auto.id)).toBe('Fox × June')
  expect(await title(mine.id)).toBe('Mine')
})

it('tells two threads with the same pair apart, and a label wins', async () => {
  const one = await add(sim.start('juneblog', 'who: Felix & June', ['v: college'])), two = await add(sim.start('juneblog', 'who: Felix & June'))
  expect(await title(one.id)).toBe('Felix × June — college')
  expect(await title(two.id)).toMatch(/^Felix × June — \d+ [A-Z][a-z]{2}$/)
  await call(`/starters/${two.id}`, 'PATCH', { label: 'rooftop' })
  expect(await title(two.id)).toBe('Felix × June — rooftop')
  expect((await call('/inbox?q=june')).branches).toHaveLength(2)
  expect((await call('/inbox?q=felix')).branches).toHaveLength(2)
})

it('a second partner joins the title at the end', async () => {
  const root = sim.start('juneblog', 'The rain had not stopped.')
  sim.reply('theoblog', root, 'Theo waves.')
  const thread = await add(root, { partnerBlogIdentifier: 'theoblog.tumblr.com' })
  await nameThem(thread.branch.id, 'Theo')
  const again = await add(root, { partnerBlogIdentifier: 'juneblog.tumblr.com' })
  await nameThem(again.branch.id, 'June')
  expect(await title(thread.id)).toBe('Felix × Theo × June')
})

it('titles a thread added by hand, and says ? when there is no partner', async () => {
  const manual = (extra: object) => call('/starters', 'POST', { characterId: 'character-a', ...extra })
  expect((await manual({ partnerName: 'Sam' })).title).toBe('Felix × Sam')
  expect((await manual({ partnerName: 'Sam', partnerMuses: ['June'] })).title).toBe('Felix × June')
  expect((await manual({})).title).toBe('Felix × ?')
})

it('uses the writer\'s other character when both blogs are theirs', async () => {
  await fixture.env.DB.batch([
    fixture.env.DB.prepare("INSERT INTO characters (id,workspace_id,name) VALUES ('bo','a','Bo')"),
    fixture.env.DB.prepare("INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label) VALUES ('cb-bo','a','bo','connection-a','a-bo.tumblr.com','a-bo')"),
  ])
  sim.account('a', 'a-bo')
  expect((await add(plainThread('a-bo'), { partnerBlogIdentifier: 'a-bo.tumblr.com', initialTurn: 'your_turn' })).title).toBe('Felix × Bo')
})

it('still titles a thread whose first post is deleted, from what the reblog kept', async () => {
  const root = sim.start('juneblog', 'who: Felix & June')
  const mine = sim.reply('a', root, 'Felix answers.')
  sim.delete(root)
  expect((await add(mine)).title).toBe('Felix × June')
})

it('changes nothing from before the feature until the writer approves it', async () => {
  const db = fixture.env.DB
  const one = await add(sim.start('juneblog', 'who: Felix & June')), two = await add(sim.start('theoblog', 'who: Felix & Theo'))
  await db.batch([
    db.prepare("UPDATE starters SET title='Felix × juneblog',title_auto=0,title_names_seen=NULL,title_source='manual' WHERE id=?").bind(one.id),
    db.prepare("UPDATE starters SET title='The long goodbye',title_auto=0,title_names_seen=NULL,title_source='manual' WHERE id=?").bind(two.id),
  ])
  await call('/characters/character-a', 'PATCH', { name: 'Felix' })
  const review = await call('/starters/titles')
  expect(review.items.find((item: { id: string }) => item.id === one.id)).toMatchObject({ current: 'Felix × juneblog', proposed: 'Felix × June', handwritten: false })
  expect(review.items.find((item: { id: string }) => item.id === two.id)).toMatchObject({ current: 'The long goodbye', proposed: 'Felix × Theo', handwritten: true })
  expect([await title(one.id), await title(two.id)]).toEqual(['Felix × juneblog', 'The long goodbye'])
  // Another account can neither see nor change them.
  expect((await call('/starters/titles', 'GET', undefined, 'b')).items).toEqual([])
  await call('/starters/titles', 'POST', { apply: [one.id] }, 'b')
  expect(await title(one.id)).toBe('Felix × juneblog')
  await call('/starters/titles', 'POST', { apply: [one.id], keep: [two.id] })
  expect([await title(one.id), await title(two.id)]).toEqual(['Felix × June', 'The long goodbye'])
  expect((await call('/starters/titles')).items).toEqual([])
  // Undo puts the old title back and the thread back on the list.
  await call('/starters/titles', 'POST', { restore: [{ id: one.id, title: 'Felix × juneblog' }] })
  expect(await title(one.id)).toBe('Felix × juneblog')
  expect((await call('/starters/titles')).items).toMatchObject([{ id: one.id, unnamed: [] }])
  expect((await call('/inbox')).titlesToReview).toBe(1)
})

it('"Refresh names" reads the names again and updates the partner characters too', async () => {
  const root = plainThread('juneblog')
  const thread = await add(root)
  sim.posts.get(root)!.text = 'who: Felix & June\nThe rain had not stopped.'
  await call(`/starters/${thread.id}/reparse`, 'POST')
  expect(await title(thread.id)).toBe('Felix × June')
})

it('the joiner setting changes automatic titles', async () => {
  const thread = await add(sim.start('juneblog', 'who: Felix & June'))
  await call('/settings/title-joiner', 'PUT', { joiner: '&' })
  expect(await title(thread.id)).toBe('Felix & June')
  expect((await fixture.request('/api/settings/title-joiner', 'PUT', { joiner: '<b>' })).status).toBe(400)
})

it('keeps no post text as the reason for a name', async () => {
  const thread = await add(sim.start('juneblog', 'who: Felix & June, soaked to the bone'))
  const row = await fixture.env.DB.prepare('SELECT s.title_evidence AS a, b.partner_muses_evidence AS b FROM starters s JOIN reply_branches b ON b.starter_id=s.id WHERE s.id=?').bind(thread.id).first<{ a: string; b: string }>()
  expect(`${row?.a} ${row?.b}`).not.toContain('soaked')
})

it('a partner\'s renamed blog updates titles that show it', async () => {
  const root = sim.start('a', 'The rain had not stopped.'), first = sim.reply('juneblog', root, 'It never does.')
  const thread = await add(root), mine = sim.reply('a', first, 'Still.')
  expect(thread.title).toBe('Felix × @juneblog')
  const sync = (runId: string) => runRefreshBatch(fixture.env, new Date(sim.tick(3600) * 1000), 60, { fetchBudget: 400, workspaceId: 'a', runId })
  await sync('one')
  sim.rename('juneblog', 'junebug')
  sim.reply('junebug', mine, 'New name, same rain.')
  await fixture.env.DB.prepare('UPDATE reply_branches SET next_check_at=NULL').run()
  await sync('two')
  expect(await title(thread.id)).toBe('Felix × @junebug')
})

it('a thread made from a draft keeps the draft\'s title', async () => {
  const draft = await call('/reply-drafts', 'POST', { title: 'Rain idea', characterId: 'character-a' })
  const made = await call(`/reply-drafts/${draft.id}/convert`, 'POST', { starter: { characterId: 'character-a', title: 'Rain idea' } })
  expect(made.starter.title).toBe('Rain idea')
  const row = await fixture.env.DB.prepare("SELECT title, title_auto AS auto, title_names_seen AS seen FROM starters WHERE workspace_id='a'").first()
  expect(row).toEqual({ title: 'Rain idea', auto: 0, seen: 'Felix × ?' })
})

it('a phrase the old reader stored as a name is not used, while a name the writer typed always is', async () => {
  const thread = await add(plainThread('juneblog'))
  const store = async (name: string, source: string) => {
    await fixture.env.DB.prepare("UPDATE reply_branches SET partner_muses_json=?,partner_muses_source=?,partner_muses_confidence='high' WHERE id=?").bind(JSON.stringify([name]), source, thread.branch.id).run()
    await call('/characters/character-a', 'PATCH', { name: 'Felix' })
    return [await title(thread.id), (await call('/inbox')).branches[0].partnerMuses]
  }
  expect(await store('a broken heart', 'explicit_header')).toEqual(['Felix × @juneblog', []])
  await fixture.env.DB.prepare("UPDATE starters SET title='Felix × a broken heart',title_auto=0,title_names_seen=NULL").run()
  expect((await call('/starters/titles')).items).toMatchObject([{ handwritten: false, proposed: 'Felix × @juneblog' }])
  await call('/starters/titles', 'POST', { apply: [thread.id] })
  expect(await store('The Stranger', 'manual')).toEqual(['Felix × The Stranger', ['The Stranger']])
})

it('adding a tracked thread again keeps the names it has', async () => {
  const root = sim.start('juneblog', 'who: Felix & June')
  const thread = await add(root)
  sim.posts.get(root)!.text = 'The rain had not stopped.'
  await add(root)
  expect(await title(thread.id)).toBe('Felix × June')
  sim.posts.get(root)!.text = 'ft. Someone'
  await add(root)
  expect(await title(thread.id)).toBe('Felix × June')
})

it('renaming a character in Character ideas updates titles', async () => {
  const thread = await add(plainThread('juneblog'))
  await fixture.env.DB.prepare("INSERT INTO character_plans (id,workspace_id,name,source_character_id) VALUES ('plan','a','Felicity','character-a')").run()
  await call('/character-planner/plan/add-to-cast', 'POST', {})
  expect(await title(thread.id)).toBe('Felicity × @juneblog')
})

it('a new partner does not inherit the last partner\'s character', async () => {
  const one = await add(plainThread('juneblog'))
  await nameThem(one.branch.id, 'June')
  await add(plainThread('theoblog'))
  const theo = await fixture.env.DB.prepare("SELECT id FROM partners WHERE workspace_id='a' AND blog_identifier='theoblog.tumblr.com'").first<{ id: string }>()
  await call(`/branches/${one.branch.id}`, 'PATCH', { partnerId: theo!.id })
  expect(await title(one.id)).toMatch(/^Felix × @theoblog/)
  expect((await add(plainThread('theoblog'))).title).toMatch(/^Felix × @theoblog/)
})

it('in a group, one name goes to the writer it belongs to', async () => {
  const root = sim.start('juneblog', 'who: Felix & June'), mine = sim.reply('a', root, 'Felix answers.')
  sim.reply('theoblog', mine, 'Someone waves.')
  const thread = await add(root, { partnerBlogIdentifier: 'juneblog.tumblr.com' })
  expect(thread.title).toBe('Felix × June')
  await add(root, { partnerBlogIdentifier: 'theoblog.tumblr.com' })
  expect(await title(thread.id)).toBe('Felix × June × @theoblog')
  await call(`/starters/${thread.id}/reparse`, 'POST')
  expect(await title(thread.id)).toBe('Felix × June × @theoblog')
})

it('a draft that joins a tracked thread adds its partner to the title', async () => {
  const root = plainThread('juneblog'), thread = await add(root)
  await add(plainThread('theoblog'))
  const theo = await fixture.env.DB.prepare("SELECT id FROM partners WHERE workspace_id='a' AND blog_identifier='theoblog.tumblr.com'").first<{ id: string }>()
  const draft = await call('/reply-drafts', 'POST', { title: 'Rain idea', characterId: 'character-a' })
  await call(`/reply-drafts/${draft.id}/convert`, 'POST', { starter: { characterId: 'character-a', title: 'Rain idea', postUrl: sim.url(root) }, branch: { partnerId: theo!.id } })
  expect(await title(thread.id)).toBe('Felix × @juneblog × @theoblog')
})

it('giving one of your blogs to a character titles the threads with that blog, and taking it back undoes it', async () => {
  const thread = await add(plainThread('juneblog'))
  await fixture.env.DB.prepare("INSERT INTO characters (id,workspace_id,name) VALUES ('june','a','June')").run()
  const connection = await fixture.env.DB.prepare("SELECT id, account_metadata_json AS meta FROM tumblr_connections WHERE workspace_id='a'").first<{ id: string; meta: string }>()
  const meta = JSON.parse(connection!.meta || '{}')
  await fixture.env.DB.prepare('UPDATE tumblr_connections SET account_metadata_json=? WHERE id=?').bind(JSON.stringify({ ...meta, blogs: [...meta.blogs ?? [], 'juneblog.tumblr.com'] }), connection!.id).run()
  const { id } = await call(`/connections/${connection!.id}/blogs`, 'POST', { characterId: 'june', blogIdentifier: 'juneblog.tumblr.com' })
  expect(await title(thread.id)).toBe('Felix × June')
  await call(`/connections/${connection!.id}/blogs/${id}`, 'DELETE')
  expect(await title(thread.id)).toBe('Felix × @juneblog')
})
