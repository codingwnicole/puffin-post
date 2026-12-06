import { afterEach, beforeEach, expect, it } from 'vitest'
import { trackingFixture, starterInput } from './tracking-fixture'

let fixture: Awaited<ReturnType<typeof trackingFixture>>
beforeEach(async () => { fixture = await trackingFixture() }, 30_000)
afterEach(async () => { await fixture?.dispose() })
const draftInput = { title: 'Owed DM', notes: 'Keep these notes', sourceUrl: 'https://discord.com/channels/@me/123', reminderAt: '2020-01-01T00:00:00.000Z' }

it('keeps primary and multiple character assignments consistent, including clearing and conflicting inputs', async () => {
  const draft = await (await fixture.request('/api/reply-drafts','POST',draftInput)).json() as any
  for (const patch of [{characterIds:['character-a']}, {characterId:null}, {characterId:'character-a'}, {characterIds:[],characterId:'character-a'}]) {
    const response = await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',patch)
    expect(response.status).toBe(200)
    const result = await response.json() as any
    expect(result.characterId).toBe(result.characterIds[0] ?? null)
    if ('characterIds' in patch) expect(result.characterIds).toEqual(patch.characterIds)
  }
})

it('rolls back draft text and primary assignment when updating the character links fails', async () => {
  const draft = await (await fixture.request('/api/reply-drafts','POST',draftInput)).json() as any
  await fixture.env.DB.exec("CREATE TRIGGER fail_draft_link BEFORE INSERT ON reply_draft_characters BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;")
  expect((await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',{notes:'Must roll back',characterIds:['character-a']})).status).toBe(500)
  const rows = await (await fixture.request('/api/reply-drafts')).json() as any[]
  expect(rows[0]).toMatchObject({notes:draftInput.notes,characterId:null,characterIds:[]})
})

it('creates optional-reference drafts, filters open/overdue and archives without exposing other workspaces', async () => {
  const response = await fixture.request('/api/reply-drafts','POST',draftInput)
  expect(response.status).toBe(201)
  const draft = await response.json() as any
  expect(draft).toMatchObject({ ...draftInput, characterId: null, partnerId: null, state: 'open' })
  expect(await (await fixture.request('/api/reply-drafts?overdue=true')).json()).toHaveLength(1)
  expect(await (await fixture.request('/api/reply-drafts','GET',undefined,'b')).json()).toEqual([])
  expect((await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',{ notes: 'stolen' },'b')).status).toBe(404)
  expect((await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',{ state: 'archived' })).status).toBe(200)
  expect(await (await fixture.request('/api/reply-drafts')).json()).toEqual([])
  expect((await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput })).status).toBe(409)
})

it('converts atomically once under concurrent requests and retries, retaining notes and references', async () => {
  const draft = await (await fixture.request('/api/reply-drafts','POST',{ ...draftInput, characterId: 'character-a', partnerId: 'partner-a' })).json() as any
  const responses = await Promise.all([1,2].map(() => fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput })))
  expect(responses.map(r => r.status)).toEqual([200,200])
  const conversions = await Promise.all(responses.map(r => r.json()))
  expect(conversions[0]).toEqual(conversions[1])
  const conversion = conversions[0] as any
  expect(conversion.branch).toMatchObject({ notes: draftInput.notes, partnerId: 'partner-a', status: 'your_turn' })
  expect(conversion.draft).toMatchObject({ state: 'converted', convertedStarterId: conversion.starter.id, convertedBranchId: conversion.branch.id })
  const retry = await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: { ...starterInput, title: 'Do not duplicate' } })
  expect(await retry.json()).toEqual(conversion)
  for (const table of ['starters','reply_branches']) expect(await fixture.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).toEqual({ n: 1 })
  expect((await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',{ notes: 'change converted' })).status).toBe(409)
  expect((await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput },'b')).status).toBe(404)
})

it('validates links/references and rolls back an interrupted conversion', async () => {
  expect((await fixture.request('/api/reply-drafts','POST',{ ...draftInput, sourceUrl: 'javascript:alert(1)' })).status).toBe(400)
  expect((await fixture.request('/api/reply-drafts','POST',{ ...draftInput, characterId: 'character-b' })).status).toBe(404)
  const draft = await (await fixture.request('/api/reply-drafts','POST',draftInput)).json() as any
  expect((await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput, branch: { partnerId: 'partner-b' } })).status).toBe(404)
  expect((await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: { ...starterInput, rootPostId: '' } })).status).toBe(400)
  await fixture.env.DB.exec("CREATE TRIGGER fail_branch BEFORE INSERT ON reply_branches BEGIN SELECT RAISE(ABORT, 'simulated storage failure'); END;")
  expect((await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput })).status).toBe(500)
  expect(await fixture.env.DB.prepare('SELECT COUNT(*) AS n FROM starters').first()).toEqual({ n: 0 })
  expect(await fixture.env.DB.prepare('SELECT state,converted_starter_id FROM reply_drafts WHERE id=?').bind(draft.id).first()).toEqual({ state: 'open', converted_starter_id: null })
})

it('edits a draft and converts explicit notes/status, while revoked membership loses access', async () => {
  const draft = await (await fixture.request('/api/reply-drafts','POST',draftInput)).json() as any
  const updated = await fixture.request(`/api/reply-drafts/${draft.id}`,'PATCH',{ title:'Revised',notes:'Revised notes',reminderAt:null,partnerId:'partner-a' })
  expect(await updated.json()).toMatchObject({ title:'Revised',notes:'Revised notes',reminderAt:null,partnerId:'partner-a' })
  const converted = await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{
    starter:starterInput,branch:{ notes:'Edited during conversion',status:'queued',partnerId:null },
  })
  expect(converted.status).toBe(200)
  expect((await converted.json() as any).branch).toMatchObject({ notes:'Edited during conversion',status:'queued',partnerId:null })
  expect(await (await fixture.request('/api/reply-drafts?state=converted')).json()).toHaveLength(1)
  await fixture.env.DB.prepare("DELETE FROM memberships WHERE workspace_id='a' AND user_id='a'").run()
  expect((await fixture.request('/api/reply-drafts')).status).toBe(403)
})

it('converting a draft whose link is already tracked joins that thread instead of duplicating it', async () => {
  const db = fixture.env.DB
  // The thread was tracked earlier through the inbox (post 12345 is a reply in thread root 999).
  await db.prepare("INSERT INTO starters (id,workspace_id,character_id,title,source,root_post_id,root_blog_id,thread_root_id,thread_root_blog_id) VALUES ('tracked','a','character-a','Tracked','tumblr','12345','a.tumblr.com','999','partner.tumblr.com')").run()
  await db.prepare("INSERT INTO reply_branches (id,workspace_id,starter_id,partner_id,status) VALUES ('tracked-branch','a','tracked','partner-a','their_turn')").run()
  const draft = await (await fixture.request('/api/reply-drafts','POST',{ ...draftInput, partnerId: 'partner-a' })).json() as any
  const response = await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter: starterInput })
  expect(response.status).toBe(200)
  const conversion = await response.json() as any
  expect(conversion.starter.id).toBe('tracked')
  expect(conversion.branch.id).toBe('tracked-branch')
  expect(await db.prepare("SELECT COUNT(*) AS n FROM starters WHERE workspace_id='a'").first()).toEqual({ n: 1 })
  expect(await db.prepare("SELECT COUNT(*) AS n FROM reply_branches WHERE workspace_id='a'").first()).toEqual({ n: 1 })
})

it('a converted draft from a custom-domain link returns its saved result on retry, even when Tumblr is unreachable', async () => {
  const original = globalThis.fetch
  try {
    globalThis.fetch = (async (url: string | URL | Request) => String(url).startsWith('https://api.tumblr.com/v2/blog/my-rp.example/info')
      ? Response.json({ response: { blog: { name: 'my-rp' } } })
      : new Response('unexpected', { status: 500 })) as typeof fetch
    const draft = await (await fixture.request('/api/reply-drafts','POST',{ ...draftInput, characterId: 'character-a' })).json() as any
    const starter = { ...starterInput, postUrl: 'https://my-rp.example/post/777/scene' }
    const first = await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter })
    expect(first.status).toBe(200)
    const conversion = await first.json() as any
    expect(conversion.starter).toMatchObject({ rootBlogId: 'my-rp.tumblr.com', rootPostId: '777' })
    globalThis.fetch = (async () => { throw new Error('network down') }) as typeof fetch
    const retry = await fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter })
    expect(retry.status).toBe(200)
    expect(await retry.json()).toEqual(conversion)
  } finally { globalThis.fetch = original }
})

it('a request racing a successful conversion returns the saved result even if its own link lookup fails', async () => {
  const original = globalThis.fetch
  try {
    const draft = await (await fixture.request('/api/reply-drafts','POST',{ ...draftInput, characterId: 'character-a' })).json() as any
    const starter = { ...starterInput, postUrl: 'https://my-rp.example/post/778' }
    let calls = 0
    globalThis.fetch = (async () => {
      calls += 1
      if (calls === 1) return Response.json({ response: { blog: { name: 'my-rp' } } })
      // Whichever lookup comes second fails, but only after the other request has saved the conversion.
      for (let tries = 0; tries < 200; tries++) {
        const row = await fixture.env.DB.prepare('SELECT state FROM reply_drafts WHERE id=?').bind(draft.id).first<{ state: string }>()
        if (row?.state === 'converted') break
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      throw new Error('network down')
    }) as typeof fetch
    const [a, b] = await Promise.all([1, 2].map(() => fixture.request(`/api/reply-drafts/${draft.id}/convert`,'POST',{ starter })))
    expect(calls).toBe(2)
    expect([a.status, b.status]).toEqual([200, 200])
    expect(await b.json()).toEqual(await a.json())
  } finally { globalThis.fetch = original }
})
