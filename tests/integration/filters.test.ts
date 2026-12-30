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
  describe('which tags filter Home',()=>{
    type Tag={id:string;displayLabel:string;inFilter:number}
    async function setup(){
      const fx=await trackingFixture();dispose=fx.dispose
      const starter=await fx.request('/api/starters','POST',starterInput).then(r=>r.json() as Promise<{id:string}>) // imports ooc, open, a/o
      const list=(tenant='a')=>fx.request('/api/tags','GET',undefined,tenant).then(r=>r.json() as Promise<Tag[]>)
      const named=async(label:string)=>(await list()).find(t=>t.displayLabel===label)!
      const add=async(label:string,starterId:string,tenant='a')=>{const tag=await fx.request('/api/tags','POST',{label},tenant).then(r=>r.json() as Promise<Tag>);await fx.request(`/api/tags/${tag.id}/starters/${starterId}`,'POST',undefined,tenant);return tag}
      const inFilterIds=async(tenant='a')=>(await list(tenant)).filter(t=>t.inFilter).map(t=>t.id)
      return {fx,starter,named,add,inFilterIds}
    }
    it('imported tags start outside the filter, typed tags start inside',async()=>{
      const {starter,named,add}=await setup()
      await add('slow burn',starter.id)
      expect((await named('ooc')).inFilter).toBe(0)
      expect((await named('slow burn')).inFilter).toBe(1)
      expect((await add('OOC',starter.id)).inFilter).toBe(1) // typed over an imported tag
      expect((await named('ooc')).inFilter).toBe(1)
    })
    it("saves the choice and ignores another account's tags",async()=>{
      const {fx,starter,add,inFilterIds}=await setup()
      const other=await fx.request('/api/starters','POST',{...starterInput,characterId:'character-b',postUrl:'https://b.tumblr.com/post/222'},'b').then(r=>r.json() as Promise<{id:string}>)
      const mine=(await add('mine',starter.id)).id, theirs=(await add('theirs',other.id,'b')).id
      await add('dropped',starter.id)
      expect((await fx.request('/api/tags/filter','PUT',{ids:[mine,theirs]})).status).toBe(204)
      expect(await inFilterIds('a')).toEqual([mine])
      expect(await inFilterIds('b')).toEqual([theirs])
      expect((await fx.request('/api/tags/filter','PUT',{ids:'nope'})).status).toBe(400)
      expect((await fx.request('/api/tags/filter','PUT',{ids:Array(5001).fill('x')})).status).toBe(400)
      expect(await inFilterIds('a')).toEqual([mine])
    })
  })
})
