import { afterEach, expect, it } from 'vitest'
import { runRefreshBatch } from '../../src/refresh/runner'
import { sendActivityRequirementReminders } from '../../src/routes/activity-requirements'
import { starterInput, trackingFixture } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>> | undefined
afterEach(async () => { await fixture?.dispose(); fixture = undefined })

it('persists notification controls without deleting working push subscriptions', async () => {
  fixture = await trackingFixture()
  await fixture.env.DB.prepare('INSERT INTO push_subscriptions (id,workspace_id,user_id,endpoint) VALUES (?,?,?,?)')
    .bind('push-a', 'a', 'a', 'https://push.example.net/subscription/a').run()
  const initial = await (await fixture.request('/api/notifications/preferences')).json() as any
  expect(initial).toMatchObject({ pushEnabled: true, pushDevices: 1, emailAvailable: false })
  const saved = await fixture.request('/api/notifications/preferences', 'PUT', {
    inAppEnabled: false, pushEnabled: true, globalMuted: true,
    notifyReplies: false, notifyReminders: true, notifyPossibleThreads: false, notifyActivityRequirements: true,
    timezone: 'America/Chicago', quietStartLocal: 22, quietEndLocal: 7,
  })
  expect(saved.status).toBe(200)
  expect((await (await fixture.request('/api/notifications/preferences')).json() as any)).toMatchObject({
    pushEnabled: true, pushDevices: 1, inAppEnabled: false, notifyReplies: false, notifyPossibleThreads: false,
    globalMuted: true, timezone: 'America/Chicago', quietStartLocal: 22, quietEndLocal: 7,
  })
  expect((await fixture.request('/api/notifications/preferences', 'PUT', {
    inAppEnabled: true, pushEnabled: true, globalMuted: false,
    notifyReplies: true, notifyReminders: true, notifyPossibleThreads: true, notifyActivityRequirements: true,
    timezone: 'Not/AZone', quietStartLocal: null, quietEndLocal: null,
  })).status).toBe(400)
  expect((await (await fixture.request('/api/notifications/preferences', 'GET', undefined, 'b')).json() as any).pushDevices).toBe(0)
})

it('keeps activity requirements scoped and labels manual logs as manual', async () => {
  fixture = await trackingFixture()
  const groupResponse = await fixture.request('/api/rp-groups', 'POST', { name: 'Seven Day RP' })
  const group = await groupResponse.json() as { id: string }
  await fixture.request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
  const requirement = {
    groupId: group.id, scope: 'character', characterId: 'character-a', blogIdentifier: null,
    intervalDays: 7, reminderBeforeHours: 24, reminderDue: true, reminderOverdue: true,
    graceHours: 0, enabled: true, allowManual: false, timezone: 'America/Chicago',
  }
  const created = await fixture.request('/api/activity-requirements', 'POST', requirement)
  expect(created.status).toBe(201)
  const id = (await created.json() as { id: string }).id
  expect((await fixture.request(`/api/activity-requirements/${id}/manual`, 'POST', { activityAt: '2026-11-25T12:00:00.000Z' })).status).toBe(403)
  const updated = await fixture.request('/api/activity-requirements', 'POST', { ...requirement, id, allowManual: true })
  expect(updated.status, await updated.clone().text()).toBe(200)
  expect((await fixture.request(`/api/activity-requirements/${id}/manual`, 'POST', { activityAt: '2026-11-25T12:00:00.000Z', note: 'posted on Tumblr' })).status).toBe(201)
  const overview = await (await fixture.request('/api/activity-requirements')).json() as any
  expect(overview.requirements[0]).toMatchObject({ id, intervalDays: 7, timezone: 'America/Chicago', lastActivitySource: 'manual' })
  const otherWorkspace = await (await fixture.request('/api/activity-requirements', 'GET', undefined, 'b')).json() as any
  expect(otherWorkspace.requirements).toHaveLength(0)
})

// About 20 sequential API round trips plus refreshes: ~4.2s locally, past vitest's 5s default on CI runners, hence the 20s timeout.
it('remembers each blog’s qualifying reply when a partner replies and Tumblr notes change', async () => {
  fixture = await trackingFixture()
  const { env, request } = fixture
  const tumblr = globalThis as typeof globalThis & {
    __tumblrStubPosts?: Record<string, unknown>
    __tumblrStubNotes?: { notes: unknown[] }
  }
  const reblog = (postId: string, blog: string, parent: string, date: string) => ({
    type: 'reblog', post_id: postId, blog_name: blog,
    reblog_parent_blog_name: parent, timestamp: Date.parse(date) / 1000,
  })
  const own = '2026-11-25T12:00:00.000Z'
  const side = '2026-11-26T12:00:00.000Z'
  const latest = '2026-11-28T12:00:00.000Z'
  const partnerReply = reblog('903', 'partner', 'a', '2026-11-27T12:00:00.000Z')
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE tumblr_connections SET account_metadata_json=? WHERE id='connection-a'")
        .bind(JSON.stringify({ blogs: ['a.tumblr.com', 'a-side.tumblr.com', 'other-muse.tumblr.com'] })),
      env.DB.prepare("INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES ('blog-a-side', 'a', 'character-a', 'connection-a', 'a-side.tumblr.com', 'Sideblog')"),
      env.DB.prepare("INSERT INTO characters (id, workspace_id, name) VALUES ('other-muse', 'a', 'Other muse')"),
      env.DB.prepare("INSERT INTO character_blogs (id, workspace_id, character_id, tumblr_connection_id, blog_identifier, display_label) VALUES ('blog-other-muse', 'a', 'other-muse', 'connection-a', 'other-muse.tumblr.com', 'Other muse')"),
    ])
    const group = await (await request('/api/rp-groups', 'POST', { name: 'Activity evidence' })).json() as { id: string }
    expect((await request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })).status).toBe(204)
    const addRequirement = async (scope: 'group' | 'character' | 'blog', filter = {}) => {
      const response = await request('/api/activity-requirements', 'POST', { groupId: group.id, scope, intervalDays: 7, ...filter })
      expect(response.status).toBe(201)
      return (await response.json() as { id: string }).id
    }
    const groupRule = await addRequirement('group')
    const characterRule = await addRequirement('character', { characterId: 'character-a' })
    const primaryRule = await addRequirement('blog', { blogIdentifier: 'a.tumblr.com' })
    const sideRule = await addRequirement('blog', { blogIdentifier: 'a-side.tumblr.com' })
    const overview = async () => {
      const response = await request('/api/activity-requirements')
      expect(response.status).toBe(200)
      const { requirements } = await response.json() as {
        requirements: Array<{ id: string; lastActivityAt: string | null; deadlineAt: string }>
      }
      return Object.fromEntries(requirements.map(item => [item.id, item]))
    }

    tumblr.__tumblrStubPosts = {
      'a:901': {
        reblogged_root_id: '100', reblogged_root_name: 'partner',
        reblogged_from_id: '100', reblogged_from_name: 'partner',
        timestamp: Date.parse(own) / 1000,
      },
    }
    const imported = await request('/api/starters', 'POST', {
      ...starterInput, groupId: group.id, postUrl: 'https://a.tumblr.com/post/901',
    })
    expect(imported.status, await imported.clone().text()).toBe(201)
    const { branch } = await imported.json() as { branch: { id: string } }
    expect((await overview())[groupRule].lastActivityAt).toBe(own)

    tumblr.__tumblrStubNotes = {
      notes: [partnerReply, reblog('905', 'other-muse', 'partner', '2026-11-27T10:00:00.000Z')],
    }
    const refresh = (at: string) => runRefreshBatch(env, new Date(at), 10, { workspaceId: 'a' })
    expect((await refresh('2026-11-27T13:00:00Z')).failed).toBe(0)
    expect(await env.DB.prepare("SELECT last_poster AS poster FROM reply_branches WHERE id=?").bind(branch.id).first()).toEqual({ poster: 'partner.tumblr.com' })
    const afterPartner = await overview()
    expect(afterPartner[groupRule]).toMatchObject({ lastActivityAt: own, deadlineAt: '2026-12-02T12:00:00.000Z' })
    expect(afterPartner[characterRule].lastActivityAt).toBe(own)
    expect(afterPartner[primaryRule].lastActivityAt).toBe(own)
    expect(afterPartner[sideRule].lastActivityAt).toBeNull()

    const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])
    env.PUSH_VAPID_PRIVATE_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey))
    expect((await request('/api/push/subscription', 'POST', { endpoint: 'https://fcm.googleapis.com/audit-fixture' })).status).toBe(204)
    await sendActivityRequirementReminders(env, new Date('2026-12-02T12:05:00Z'))
    await sendActivityRequirementReminders(env, new Date('2026-12-02T12:10:00Z'))
    expect((await env.DB.prepare(`SELECT deadline_at AS deadlineAt, reminder_kind AS kind, delivery_status AS status
      FROM rp_activity_requirement_deliveries WHERE workspace_id='a' AND requirement_id=?`).bind(groupRule).all()).results)
      .toEqual([{ deadlineAt: '2026-12-02T12:00:00.000Z', kind: 'due', status: 'delivered' }])

    // A delayed note can reveal a qualifying reply even when the latest post has already been seen.
    tumblr.__tumblrStubNotes.notes.push(reblog('902', 'a-side', 'partner', side))
    expect((await refresh('2026-11-27T14:00:00Z')).failed).toBe(0)
    const recovered = await overview()
    expect(recovered[groupRule].lastActivityAt).toBe(side)
    expect(recovered[characterRule].lastActivityAt).toBe(side)
    expect(recovered[primaryRule].lastActivityAt).toBe(own)
    expect(recovered[sideRule].lastActivityAt).toBe(side)

    tumblr.__tumblrStubNotes.notes = [reblog('904', 'a', 'partner', latest)]
    expect((await refresh('2026-11-28T13:00:00Z')).failed).toBe(0)
    tumblr.__tumblrStubNotes.notes = [partnerReply, reblog('901', 'a', 'partner', own)]
    expect((await refresh('2026-11-28T14:00:00Z')).failed).toBe(0)
    const final = await overview()
    expect(final[groupRule].lastActivityAt).toBe(latest)
    expect(final[primaryRule].lastActivityAt).toBe(latest)
    expect(final[sideRule].lastActivityAt).toBe(side)

    tumblr.__tumblrStubPosts['other-muse:906'] = {
      reblogged_root_id: '100', reblogged_root_name: 'partner',
      reblogged_from_id: '100', reblogged_from_name: 'partner',
      timestamp: Date.parse('2026-11-29T12:00:00Z') / 1000,
    }
    const reimported = await request('/api/starters', 'POST', {
      ...starterInput, characterId: 'other-muse', postUrl: 'https://other-muse.tumblr.com/post/906',
    })
    expect(reimported.status).toBe(201)
    expect(await reimported.json()).toMatchObject({ characterId: 'character-a', branch: { id: branch.id } })
    expect((await overview())[characterRule].lastActivityAt).toBe(latest)
  } finally {
    delete tumblr.__tumblrStubPosts
    delete tumblr.__tumblrStubNotes
  }
}, 20_000)

it('credits an assigned blog replying to a different owned blog’s starter', async () => {
  fixture = await trackingFixture()
  const { env, request } = fixture
  const tumblr = globalThis as typeof globalThis & {
    __tumblrStubPosts?: Record<string, unknown>
    __tumblrStubNotes?: { notes: unknown[] }
  }
  const posted = '2026-11-25T12:00:00.000Z'
  try {
    await env.DB.prepare("UPDATE tumblr_connections SET account_metadata_json=? WHERE id='connection-a'")
      .bind(JSON.stringify({ blogs: ['a.tumblr.com', 'a-partner.tumblr.com'] })).run()
    const group = await (await request('/api/rp-groups', 'POST', { name: 'Shared starter' })).json() as { id: string }
    await request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
    expect((await request('/api/activity-requirements', 'POST', { groupId: group.id, scope: 'group', intervalDays: 7 })).status).toBe(201)
    tumblr.__tumblrStubPosts = {
      'a:901': {
        reblogged_root_id: '100', reblogged_root_name: 'a-partner',
        reblogged_from_id: '100', reblogged_from_name: 'a-partner',
        timestamp: Date.parse(posted) / 1000,
      },
    }
    tumblr.__tumblrStubNotes = { notes: [{
      type: 'reblog', post_id: '900', blog_name: 'a-partner',
      reblog_parent_blog_name: 'a', timestamp: Date.parse('2026-11-24T12:00:00Z') / 1000,
    }] }
    const imported = await request('/api/starters', 'POST', {
      ...starterInput, groupId: group.id, postUrl: 'https://a.tumblr.com/post/901', partnerBlogIdentifier: 'a-partner.tumblr.com',
    })
    expect(imported.status, await imported.clone().text()).toBe(201)
    expect((await imported.json() as { branch: { status: string } }).branch.status).toBe('their_turn')
    const response = await request('/api/activity-requirements')
    expect((await response.json() as { requirements: unknown[] }).requirements)
      .toEqual([expect.objectContaining({ lastActivityAt: posted, lastActivitySource: 'tumblr' })])
  } finally {
    delete tumblr.__tumblrStubPosts
    delete tumblr.__tumblrStubNotes
  }
})

it('uses a verified current reply recorded by an older worker after migration', async () => {
  fixture = await trackingFixture()
  const { env, request } = fixture
  const group = await (await request('/api/rp-groups', 'POST', { name: 'Mixed Worker versions' })).json() as { id: string }
  await request(`/api/rp-groups/${group.id}/characters`, 'POST', { characterId: 'character-a' })
  const imported = await request('/api/starters', 'POST', { ...starterInput, groupId: group.id, partnerName: 'Partner' })
  expect(imported.status).toBe(201)
  const { branch } = await imported.json() as { branch: { id: string } }
  expect((await request('/api/activity-requirements', 'POST', { groupId: group.id, scope: 'group', intervalDays: 7 })).status).toBe(201)

  const posted = '2026-11-29T12:00:00.000Z'
  await env.DB.prepare("UPDATE reply_branches SET latest_post_id='906', last_poster='a.tumblr.com', last_activity_at=? WHERE id=?")
    .bind(posted, branch.id).run()
  const response = await request('/api/activity-requirements')
  expect((await response.json() as { requirements: unknown[] }).requirements)
    .toEqual([expect.objectContaining({ lastActivityAt: posted, lastActivitySource: 'tumblr' })])
})

