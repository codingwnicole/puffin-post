import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { trackingFixture, starterInput } from './tracking-fixture'
import { runRefreshBatch } from '../../src/refresh/runner'

interface Starter { id: string; groupId: string | null; archived: number; archivedAt: string | null; premise: string; description: string; branch?: unknown }
interface InboxBranch { starterId: string; groupId: string | null; groupName: string | null; rpUnsortedReason: string }

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterAll(async () => { await fixture.dispose() })

describe('B15: Thread archive/restore', () => {
  it('should archive a starter and restore it', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    expect(created.status).toBe(201)
    const starter = await created.json() as Starter
    expect(starter.archived).toBe(0)

    // Archive the starter
    const archived = await fixture.request(`/api/starters/${starter.id}/archive`, 'POST')
    expect(archived.status).toBe(200)
    const archivedBody = await archived.json() as { starter: Starter }
    expect(archivedBody.starter.archived).toBe(1)
    expect(archivedBody.starter.archivedAt).toBeTruthy()

    // 404 for unknown starter
    const missing = await fixture.request('/api/starters/nope/archive', 'POST')
    expect(missing.status).toBe(404)
  })

  it('should restore an archived starter', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    expect(created.status).toBe(201)
    const starter = await created.json() as Starter

    await fixture.request(`/api/starters/${starter.id}/archive`, 'POST')
    const restored = await fixture.request(`/api/starters/${starter.id}/restore`, 'POST')
    expect(restored.status).toBe(200)
    const restoredBody = await restored.json() as { starter: Starter }
    expect(restoredBody.starter.archived).toBe(0)
    expect(restoredBody.starter.archivedAt).toBeNull()
  })
})

describe('Finished threads', () => {
  it('files a finished thread apart from archived ones and restores it', async () => {
    const [a, b] = await Promise.all([fixture.request('/api/starters', 'POST', { ...starterInput, partnerName: 'rowan' }), fixture.request('/api/starters', 'POST', { ...starterInput, partnerName: 'rowan', title: 'Second scene', postUrl: 'https://a.tumblr.com/post/999001' })])
    const finished = (await a.json()) as Starter & { finishedAt: string | null }, archived = (await b.json()) as Starter
    const done = await fixture.request(`/api/starters/${finished.id}/finish`, 'POST')
    expect(done.status).toBe(200)
    const body = await done.json() as { starter: Starter & { finishedAt: string | null } }
    expect(body.starter.archived).toBe(1)
    expect(body.starter.finishedAt).toBeTruthy()
    await fixture.request(`/api/starters/${archived.id}/archive`, 'POST')
    const ids = async (q: string) => ((await (await fixture.request(`/api/inbox?${q}`)).json()) as { branches: InboxBranch[] }).branches.map(x => x.starterId)
    expect(await ids('finishedOnly=true')).toEqual([finished.id])
    expect(await ids('archivedOnly=true')).toEqual([archived.id])
    expect(await ids('')).toEqual([])
    const restored = await (await fixture.request(`/api/starters/${finished.id}/restore`, 'POST')).json() as { starter: Starter & { finishedAt: string | null } }
    expect(restored.starter.archived).toBe(0)
    expect(restored.starter.finishedAt).toBeNull()
    expect(await ids('finishedOnly=true')).toEqual([])
    expect((await fixture.request('/api/starters/nope/finish', 'POST')).status).toBe(404)
  })
})

describe('B16: Premise editing', () => {
  it('saving the scene summary replaces the summary read from the post, so cards show it too', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter

    // Update premise
    const updated = await fixture.request(`/api/starters/${starter.id}/premise`, 'PATCH', { premise: 'The world is ending' })
    expect(updated.status).toBe(200)
    const updatedBody = await updated.json() as Starter
    expect(updatedBody.premise).toBe('The world is ending')
    expect(updatedBody.description).toBe('The world is ending') // one summary, shown on cards
  })
})

describe('B12: Unsorted group fallback', () => {
  it('should apply single RP group membership when starter has no explicit group', async () => {
    const groupCreated = await fixture.request('/api/rp-groups', 'POST', { name: 'Test Group' })
    expect(groupCreated.status).toBe(201)
    const group = await groupCreated.json() as { id: string; name: string }
    const membership = await fixture.request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
    expect(membership.status).toBe(204)
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    expect(starter.groupId).toBe(group.id)
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    await fixture.env.DB.prepare('UPDATE starters SET rp_group_id=NULL WHERE id=?').bind(starter.id).run()
    const inbox = await fixture.request('/api/inbox')
    const inboxBody = await inbox.json() as { branches: InboxBranch[] }
    const branch = inboxBody.branches.find((b) => b.starterId === starter.id)
    expect(branch).toBeDefined()
    expect(branch!.groupId).toBe(group.id)
    expect(branch!.groupName).toBe('Test Group')
    expect(branch!.rpUnsortedReason).toBe('none')
  })

  it('treats an explicit group that no longer exists as missing and falls back (B12 Diana case)', async () => {
    const group = await (await fixture.request('/api/rp-groups', 'POST', { name: 'Only Group' })).json() as { id: string }
    await fixture.request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
    const starter = await (await fixture.request('/api/starters', 'POST', starterInput)).json() as Starter
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    await fixture.env.DB.prepare("UPDATE starters SET rp_group_id='deleted-group' WHERE id=?").bind(starter.id).run()
    const branch = (await (await fixture.request('/api/inbox')).json() as { branches: InboxBranch[] }).branches.find(b => b.starterId === starter.id)!
    expect(branch.groupId).toBe(group.id)
    expect(branch.groupName).toBe('Only Group')
  })

  it('should return groupId null and multiple_rps reason for two memberships', async () => {
    const g1 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group One' })).json()) as { id: string }
    const g2 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group Two' })).json()) as { id: string }
    await fixture.request(`/api/rp-groups/${g1.id}/characters`, 'POST', { characterId: 'character-a' })
    await fixture.request(`/api/rp-groups/${g2.id}/characters`, 'POST', { characterId: 'character-a' })
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    expect(starter.groupId).toBeNull()
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    const inbox = await fixture.request('/api/inbox')
    const inboxBody = await inbox.json() as { branches: InboxBranch[] }
    const branch = inboxBody.branches.find((b) => b.starterId === starter.id)
    expect(branch).toBeDefined()
    expect(branch!.groupId).toBeNull()
    expect(branch!.groupName).toBeNull()
    expect(branch!.rpUnsortedReason).toBe('multiple_rps')
  })

  it('should let an explicit group override the fallback', async () => {
    const g1 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group One' })).json()) as { id: string }
    const g2 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group Two' })).json()) as { id: string }
    await fixture.request(`/api/rp-groups/${g1.id}/characters`, 'POST', { characterId: 'character-a' })
    await fixture.request(`/api/rp-groups/${g2.id}/characters`, 'POST', { characterId: 'character-a' })
    const created = await fixture.request('/api/starters', 'POST', { ...starterInput, groupId: g1.id })
    const starter = await created.json() as Starter
    expect(starter.groupId).toBe(g1.id)
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    const inbox = await fixture.request('/api/inbox')
    const inboxBody = await inbox.json() as { branches: InboxBranch[] }
    const branch = inboxBody.branches.find((b) => b.starterId === starter.id)
    expect(branch).toBeDefined()
    expect(branch!.groupId).toBe(g1.id)
    expect(branch!.groupName).toBe('Group One')
    expect(branch!.rpUnsortedReason).toBe('none')
  })

  it('should persist group assignment via the thread endpoint', async () => {
    const g1 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group One' })).json()) as { id: string }
    const g2 = (await (await fixture.request('/api/rp-groups', 'POST', { name: 'Group Two' })).json()) as { id: string }
    await fixture.request(`/api/rp-groups/${g1.id}/characters`, 'POST', { characterId: 'character-a' })
    await fixture.request(`/api/rp-groups/${g2.id}/characters`, 'POST', { characterId: 'character-a' })
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    expect(starter.groupId).toBeNull()
    const assigned = await fixture.request(`/api/rp-groups/threads/${starter.id}`, 'POST', { groupId: g2.id })
    expect(assigned.status).toBe(204)
    // Verify the DB was updated
    const dbRow = await fixture.env.DB.prepare('SELECT rp_group_id AS rpGroupId FROM starters WHERE id=?').bind(starter.id).first() as { rpGroupId: string | null }
    expect(dbRow.rpGroupId).toBe(g2.id)
    // Now create a branch so it appears in the inbox
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    const inbox = await fixture.request('/api/inbox')
    const inboxBody = await inbox.json() as { branches: InboxBranch[] }
    const branch = inboxBody.branches.find((b) => b.starterId === starter.id)
    expect(branch).toBeDefined()
    expect(branch!.groupId).toBe(g2.id)
    expect(branch!.groupName).toBe('Group Two')
    expect(branch!.rpUnsortedReason).toBe('none')
  })
})

describe('B15 sync safety', () => {
  // Archived threads keep syncing (so a restore shows the latest reply; see refresh.test.ts),
  // but a refresh must never pull one back into the active inbox or un-archive it.
  it('refreshing an archived starter keeps it archived and out of the active inbox', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    await fixture.request(`/api/starters/${starter.id}/archive`, 'POST')

    await runRefreshBatch(fixture.env, new Date('2026-01-01T00:00:00Z'), 10)
    const active = (await (await fixture.request('/api/inbox')).json()) as { branches: { starterId: string }[] }
    expect(active.branches.some(b => b.starterId === starter.id)).toBe(false)
    const inbox = (await (await fixture.request('/api/inbox?includeArchived=true')).json()) as { branches: { starterId: string; starterArchived: number; refreshError: string | null }[] }
    const branch = inbox.branches.find(b => b.starterId === starter.id)!
    expect(branch.starterArchived).toBe(1)
    expect(branch.refreshError).toBeNull()
  })

  it('a refresh that updates the preview leaves the premise unchanged', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    await fixture.request(`/api/starters/${starter.id}/premise`, 'PATCH', { premise: 'My scene notes.' })

    const originalFetch = globalThis.fetch
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id: 'updated-1', blog_name: 'partner-a.tumblr.com', reblogged_from: null, state: 'published', type: 'text',
      date: '2026-01-02T00:00:00.000Z', timestamp: 1767312000, is_substate: false, reblog_key: 'b',
      reblogged_root_id: 10, reblogged_root_url: 'https://a.tumblr.com/post/10',
      caption: [{ type: 'paragraph', label: '', href: null, text: 'New reply from Tumblr.' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
    try {
      await runRefreshBatch(fixture.env, new Date('2026-01-02T00:00:00Z'), 10)
    } finally {
      globalThis.fetch = originalFetch
    }
    const fetched = await fixture.request(`/api/starters/${starter.id}`)
    const starterBody = (await fetched.json()) as { starter: { premise: string } }
    expect(starterBody.starter.premise).toBe('My scene notes.')
  })

  it('archived threads are excluded from owed and due-soon counts', async () => {
    const created = await fixture.request('/api/starters', 'POST', starterInput)
    const starter = await created.json() as Starter
    await fixture.request(`/api/starters/${starter.id}/branches`, 'POST', { partnerId: 'partner-a' })
    await fixture.request(`/api/starters/${starter.id}/archive`, 'POST')
    const inbox = (await (await fixture.request('/api/inbox')).json()) as { yourTurnCount: number; dueSoonCount: number }
    expect(inbox.yourTurnCount).toBe(0)
    expect(inbox.dueSoonCount).toBe(0)
  })
})
