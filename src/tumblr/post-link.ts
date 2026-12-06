import { parseTumblrPostReference, type TumblrPostReference } from './normalize'

/**
 * Turns any link a writer pastes for a Tumblr post into the `name.tumblr.com` + post id the rest of
 * the app uses. On top of the plain tumblr.com forms (parseTumblrPostReference) this accepts:
 * - short links (tmblr.co/…), by following their redirect. Only tmblr.co itself is ever fetched.
 * - custom-domain blogs (myblog.com/post/123/…). The domain is never fetched: Tumblr's API is asked
 *   which blog owns it, so the stored identifier matches the one Tumblr uses everywhere else.
 */
export interface PostLinkOptions { consumerKey: string; fetch?: typeof fetch }

const SHORT_HOSTS = new Set(['tmblr.co', 'www.tmblr.co'])
const MAX_SHORT_HOPS = 3
const TIMEOUT_MS = 8_000
// A real public domain: dot-separated labels ending in a letters-only TLD, so no IPs, localhost or ports.
const DOMAIN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export async function resolveTumblrPostLink(value: string, options: PostLinkOptions): Promise<TumblrPostReference> {
  const run = options.fetch ?? fetch
  const url = await expandShortLink(parseUrl(value), run)
  try { return parseTumblrPostReference(url.href) } catch { /* not a tumblr.com link: maybe a custom domain */ }
  const host = url.hostname.toLowerCase()
  const post = /^\/post\/(\d{1,30})(?:\/|$)/.exec(url.pathname)
  if (!post || !DOMAIN.test(host) || host.endsWith('.tumblr.com') || host === 'tumblr.com' || SHORT_HOSTS.has(host)) throw new Error('Invalid Tumblr post URL')
  return { blogIdentifier: await blogForCustomDomain(host, options.consumerKey, run), postId: post[1] }
}

function parseUrl(value: string): URL {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Invalid Tumblr post URL') }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Invalid Tumblr post URL')
  return url
}

async function expandShortLink(start: URL, run: typeof fetch): Promise<URL> {
  let url = start
  for (let hop = 0; SHORT_HOSTS.has(url.hostname.toLowerCase()); hop++) {
    if (hop >= MAX_SHORT_HOPS) throw new Error('Tumblr post not found')
    const response = await run(`https://tmblr.co${url.pathname}${url.search}`, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
      .catch(() => { throw new Error('Tumblr post not found') })
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null
    if (!location) throw new Error('Tumblr post not found')
    url = parseUrl(new URL(location, url).href)
  }
  return url
}

async function blogForCustomDomain(host: string, consumerKey: string, run: typeof fetch): Promise<string> {
  const response = await run(`https://api.tumblr.com/v2/blog/${encodeURIComponent(host)}/info?api_key=${encodeURIComponent(consumerKey)}`, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
    .catch(() => { throw new Error('Tumblr post not found') })
  // 404: the domain isn't a Tumblr blog, so the pasted link isn't a Tumblr post.
  if (response.status === 404) throw new Error('Invalid Tumblr post URL')
  if (!response.ok) throw new Error('Tumblr post not found')
  const name = ((await response.json().catch(() => null)) as { response?: { blog?: { name?: unknown } } } | null)?.response?.blog?.name
  if (typeof name !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(name)) throw new Error('Tumblr post not found')
  return `${name.toLowerCase()}.tumblr.com`
}
