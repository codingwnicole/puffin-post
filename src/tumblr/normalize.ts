export interface TumblrPostReference { blogIdentifier: string; postId: string }

// People paste a tag page link (tumblr.com/tagged/x, blog.tumblr.com/tagged/x) where a tag belongs: keep only the tag.
export function tagFromTagPage(value: string): string {
  const tagged = /^https?:\/\/\S*\/tagged\/([^/?#]+)/i.exec(value.trim())
  if (!tagged) return value
  const plain = tagged[1].replace(/\+/g, ' ')
  try { return decodeURIComponent(plain) } catch { return plain }
}

export function normalizeTumblrTag(value: string): string {
  return tagFromTagPage(value).trim().replace(/^#/, '').toLocaleLowerCase()
}

export function canonicalBlogIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '')
}

export function parseTumblrPostReference(value: string): TumblrPostReference {
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Invalid Tumblr post URL') }
  // Old blog links are often http://; the request only ever goes to api.tumblr.com, so upgrading is safe.
  // Only tumblr.com hosts here; short tmblr.co links and custom-domain blogs go through resolveTumblrPostLink.
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Invalid Tumblr post URL')
  if (url.hostname === 'www.tumblr.com' || url.hostname === 'tumblr.com') {
    const match = /^\/(?:blog\/view\/)?@?([a-z0-9-]+)\/(\d{1,30})(?:\/|$)/i.exec(url.pathname)
    if (!match) throw new Error('Invalid Tumblr post URL')
    return { blogIdentifier: `${match[1].toLocaleLowerCase()}.tumblr.com`, postId: match[2] }
  }
  const hosted = /^([a-z0-9-]+)\.tumblr\.com$/i.exec(url.hostname)
  if (hosted) {
    const match = /^\/post\/(\d{1,30})(?:\/|$)/.exec(url.pathname)
    if (!match) throw new Error('Invalid Tumblr post URL')
    return { blogIdentifier: canonicalBlogIdentifier(url.hostname), postId: match[1] }
  }
  throw new Error('Invalid Tumblr post URL')
}
