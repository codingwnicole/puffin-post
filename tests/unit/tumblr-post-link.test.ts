import { describe, expect, it } from 'vitest'
import { resolveTumblrPostLink } from '../../src/tumblr/post-link'

// A fake network: maps a requested URL to a response, and records every URL that was fetched.
function network(routes: Record<string, () => Response>) {
  const fetched: string[] = []
  const fake = (async (input: RequestInfo | URL) => {
    const url = String(input)
    fetched.push(url)
    const route = Object.entries(routes).find(([prefix]) => url.startsWith(prefix))
    if (!route) throw new Error(`unexpected fetch ${url}`)
    return route[1]()
  }) as typeof fetch
  return { fetched, options: { consumerKey: 'key', fetch: fake } }
}
const redirect = (location: string) => () => new Response(null, { status: 301, headers: { location } })
const blogInfo = (name: string) => () => Response.json({ response: { blog: { name } } })

describe('resolveTumblrPostLink', () => {
  it('reads plain tumblr.com links without any request', async () => {
    const net = network({})
    expect(await resolveTumblrPostLink('https://www.tumblr.com/mine/123/slug', net.options)).toEqual({ blogIdentifier: 'mine.tumblr.com', postId: '123' })
    expect(net.fetched).toEqual([])
  })

  it('follows a tmblr.co short link to the post it points at', async () => {
    const net = network({ 'https://tmblr.co/ZAbC1d': redirect('https://partner.tumblr.com/post/456/a-reply') })
    expect(await resolveTumblrPostLink('https://tmblr.co/ZAbC1d', net.options)).toEqual({ blogIdentifier: 'partner.tumblr.com', postId: '456' })
    expect(net.fetched).toEqual(['https://tmblr.co/ZAbC1d'])
  })

  it('resolves a custom-domain blog to its tumblr name without fetching the domain', async () => {
    const net = network({ 'https://api.tumblr.com/v2/blog/stories.example.com/info?': blogInfo('Partner-Blog') })
    expect(await resolveTumblrPostLink('https://stories.example.com/post/789/the-scene?ref=x', net.options)).toEqual({ blogIdentifier: 'partner-blog.tumblr.com', postId: '789' })
    expect(net.fetched).toHaveLength(1)
    expect(net.fetched[0]).toMatch(/^https:\/\/api\.tumblr\.com\//)
  })

  it('handles a short link that lands on a custom domain', async () => {
    const net = network({ 'https://tmblr.co/Zx': redirect('https://stories.example.com/post/42'), 'https://api.tumblr.com/v2/blog/stories.example.com/info?': blogInfo('writer') })
    expect(await resolveTumblrPostLink('https://tmblr.co/Zx', net.options)).toEqual({ blogIdentifier: 'writer.tumblr.com', postId: '42' })
    expect(net.fetched.every(url => url.startsWith('https://tmblr.co/') || url.startsWith('https://api.tumblr.com/'))).toBe(true)
  })

  it('rejects a domain Tumblr does not know as a blog', async () => {
    const net = network({ 'https://api.tumblr.com/': () => new Response('{}', { status: 404 }) })
    await expect(resolveTumblrPostLink('https://not-a-blog.example/post/1', net.options)).rejects.toThrow('Invalid Tumblr post URL')
  })

  it('never looks up hosts that are not public domains, or links that are not posts', async () => {
    const net = network({})
    for (const bad of ['https://127.0.0.1/post/1', 'https://localhost/post/1', 'http://intranet/post/1', 'https://[::1]/post/1', 'https://stories.example.com/tagged/rp', 'ftp://stories.example.com/post/1', 'not a link']) {
      await expect(resolveTumblrPostLink(bad, net.options)).rejects.toThrow('Invalid Tumblr post URL')
    }
    expect(net.fetched).toEqual([])
  })

  it('stops on a short link that never resolves', async () => {
    const loop = network({ 'https://tmblr.co/': redirect('https://tmblr.co/again') })
    await expect(resolveTumblrPostLink('https://tmblr.co/start', loop.options)).rejects.toThrow('Tumblr post not found')
    expect(loop.fetched).toHaveLength(3)
    const dead = network({ 'https://tmblr.co/': () => new Response('gone', { status: 404 }) })
    await expect(resolveTumblrPostLink('https://tmblr.co/gone', dead.options)).rejects.toThrow('Tumblr post not found')
  })
})
