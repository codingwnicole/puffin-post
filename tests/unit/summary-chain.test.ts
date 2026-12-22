// Reading a whole reblog chain, oldest first, from what Tumblr's API returns.
import { beforeEach, describe, expect, it } from 'vitest'
import { TumblrSim } from '../integration/tumblr-sim'
import { createTumblrClient } from '../../src/tumblr/client'
import { readChain } from '../../src/summaries/chain'

let sim: TumblrSim
const client = () => createTumblrClient({ consumerKey: 'k', consumerSecret: 's', token: 't', tokenSecret: 'ts', fetch: sim.fetch as typeof fetch })
const texts = (chain: Awaited<ReturnType<typeof readChain>>) => chain.posts.map(post => (post.gapBefore ? '…' : '') + post.text)
const read = (id: string, options: { covered?: string | null; maxFetches?: number } = {}) => {
  const root = sim.root(id), post = sim.posts.get(id)!
  return readChain(client(), { blog: `${post.blog}.tumblr.com`, postId: id, rootBlog: `${root.blog}.tumblr.com`, rootPostId: root.id, covered: options.covered ?? null, maxFetches: options.maxFetches ?? 6 })
}
beforeEach(() => { sim = new TumblrSim() })

describe('readChain', () => {
  it('reads a thread with a full trail in one call, oldest first', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('bea', one, 'two'), three = sim.reply('ann', two, 'three')
    const chain = await read(three)
    expect(texts(chain)).toEqual(['one', 'two', 'three'])
    expect(chain.posts[0]).toMatchObject({ postId: one, blog: 'ann.tumblr.com' })
    expect(chain.gaps).toBe(false)
    expect(sim.calls).toHaveLength(1)
  })
  it('walks back through trimmed trails', async () => {
    let id = sim.start('ann', 'one')
    for (const [blog, text] of [['bea', 'two'], ['ann', 'three'], ['bea', 'four']]) id = sim.reply(blog, id, text, { trail: 'parent' })
    const chain = await read(id)
    expect(texts(chain)).toEqual(['one', 'two', 'three', 'four'])
    expect(chain.gaps).toBe(false)
  })
  it('walks back when a reply kept no trail at all', async () => {
    let id = sim.start('ann', 'one')
    for (const [blog, text] of [['bea', 'two'], ['ann', 'three']]) id = sim.reply(blog, id, text, { trail: 'none' })
    expect(texts(await read(id))).toEqual(['one', 'two', 'three'])
  })
  it('follows only its own branch when a starter has several replies', async () => {
    const one = sim.start('ann', 'one')
    const bea = sim.reply('bea', one, 'bea two'), cal = sim.reply('cal', one, 'cal two')
    const beaLatest = sim.reply('ann', bea, 'to bea'), calLatest = sim.reply('ann', cal, 'to cal')
    expect(texts(await read(beaLatest))).toEqual(['one', 'bea two', 'to bea'])
    expect(texts(await read(calLatest))).toEqual(['one', 'cal two', 'to cal'])
  })
  it('returns only the new posts when the last summarised post is in the chain', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('bea', one, 'two'), three = sim.reply('ann', two, 'three')
    const chain = await read(three, { covered: two })
    expect(texts(chain)).toEqual(['three'])
    expect(chain.continues).toBe(true)
  })
  it('reads everything again when the last summarised post is no longer an ancestor', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('bea', one, 'two'), redo = sim.reply('bea', one, 'two again')
    const chain = await read(redo, { covered: two })
    expect(texts(chain)).toEqual(['one', 'two again'])
    expect(chain.continues).toBe(false)
  })
  it('says where posts are missing when a trimmed chain runs into a deleted post, and still opens with the starter', async () => {
    let id = sim.start('ann', 'one')
    const two = id = sim.reply('bea', id, 'two', { trail: 'parent' })
    const three = id = sim.reply('ann', id, 'three', { trail: 'none' })
    id = sim.reply('bea', id, 'four', { trail: 'parent' })
    sim.posts.get(three)!.text = 'three'
    sim.delete(two)
    const chain = await read(id)
    expect(texts(chain)).toEqual(['one', '…three', 'four'])
    expect(chain.gaps).toBe(true)
  })
  it('keeps the text of a deleted blog whose words survive in the trail, without naming it', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('gone', one, 'two'), three = sim.reply('ann', two, 'three')
    sim.breakTrail('gone')
    const chain = await read(three)
    expect(texts(chain)).toEqual(['one', 'two', 'three'])
    expect(chain.posts[1].blog).toBeNull()
    expect(chain.gaps).toBe(false)
  })
  it('skips blank reblogs and image-only posts instead of calling them gaps', async () => {
    const one = sim.start('ann', 'one'), blank = sim.reply('bea', one, ''), three = sim.reply('ann', blank, 'three')
    const chain = await read(three)
    expect(texts(chain)).toEqual(['one', 'three'])
    expect(chain.gaps).toBe(false)
  })
  it('stops at the call limit and reports a gap', async () => {
    let id = sim.start('ann', 'one')
    for (let n = 2; n <= 12; n++) id = sim.reply(n % 2 ? 'ann' : 'bea', id, `post ${n}`, { trail: 'none' })
    const chain = await read(id, { maxFetches: 4 })
    expect(sim.calls.length).toBeLessThanOrEqual(4)
    expect(texts(chain)).toEqual(['one', '…post 10', 'post 11', 'post 12'])
    expect(chain.gaps).toBe(true)
  })
  it('does not mistake a Tumblr outage for a deleted post', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('bea', one, 'two', { trail: 'none' })
    const real = sim.fetch
    sim.fetch = async input => String(input).includes(`id=${one}`) ? new Response('{}', { status: 503 }) : real(input)
    await expect(read(two)).rejects.toThrow()
  })
  it('fails when the newest post itself cannot be read', async () => {
    const one = sim.start('ann', 'one'), two = sim.reply('bea', one, 'two')
    const target = { ...sim.posts.get(two)! }
    sim.delete(two)
    await expect(readChain(client(), { blog: `${target.blog}.tumblr.com`, postId: two, rootBlog: 'ann.tumblr.com', rootPostId: one, covered: null, maxFetches: 6 })).rejects.toThrow('Tumblr post not found')
  })
})
