import { describe,it,expect,afterEach } from 'vitest'
import { trackingFixture,starterInput } from './tracking-fixture'

describe('combined inbox filters',()=>{
  let dispose:undefined|(()=>Promise<void>)
  afterEach(async()=>{await dispose?.()})
  it('combines character, tag, status, and search inside the active workspace',async()=>{
    const fx=await trackingFixture();dispose=fx.dispose
    const starter=await fx.request('/api/starters','POST',starterInput).then(r=>r.json() as Promise<{id:string}>)
    const tag=await fx.request('/api/tags','POST',{label:'Angst'}).then(r=>r.json() as Promise<{id:string}>)
    await fx.request(`/api/tags/${tag.id}/starters/${starter.id}`,'POST')
    await fx.request(`/api/starters/${starter.id}/branches`,'POST',{partnerId:'partner-a',status:'your_turn'})
    const result=await fx.request(`/api/inbox?characterId=character-a&tagId=${tag.id}&status=your_turn&q=open`)
    expect((await result.json() as {branches:unknown[]}).branches).toHaveLength(1)
    expect((await fx.request(`/api/inbox?tagId=${tag.id}`,'GET',undefined,'b')).status).toBe(200)
    await expect((await fx.request(`/api/inbox?tagId=${tag.id}`,'GET',undefined,'b')).json()).resolves.toMatchObject({branches:[]})
  })
  it('lists only tags still used by a thread, and answers a bad post link with a 400',async()=>{
    const fx=await trackingFixture();dispose=fx.dispose
    const starter=await fx.request('/api/starters','POST',starterInput).then(r=>r.json() as Promise<{id:string}>)
    const tag=await fx.request('/api/tags','POST',{label:'Stale'}).then(r=>r.json() as Promise<{id:string}>)
    await fx.request(`/api/tags/${tag.id}/starters/${starter.id}`,'POST')
    const labels=async()=>(await fx.request('/api/tags').then(r=>r.json() as Promise<{displayLabel:string}[]>)).map(t=>t.displayLabel)
    expect(await labels()).toContain('Stale')
    await fx.request(`/api/starters/${starter.id}`,'DELETE')
    expect(await labels()).toEqual([])
    const bad=await fx.request('/api/starters/resolve','POST',{postUrl:'https://example.com/not-tumblr'})
    expect(bad.status).toBe(400)
    expect((await bad.json() as {error:string}).error).toMatch(/Tumblr post link/)
  })
})
