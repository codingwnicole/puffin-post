import { escapeHtml } from './html'

/** One post of a thread read live from Tumblr. Never stored. */
export interface ThreadPost {
  blog: string | null; text: string; url: string | null; mine: boolean; gapBefore?: boolean
  /** The writer's words alone, set when their post also carries someone else's: an answered ask. */
  own?: string
}

const link = (url: string | null, label: string) => url && /^https?:\/\//i.test(url) ? `<a href="${escapeHtml(url)}" rel="noreferrer">${label}</a>` : label

/** The file the writer keeps: their own replies in full and a link for every other post. Loads nothing from the web. */
export function keepsakeHtml({ title, characterName, posts }: { title: string; characterName: string; posts: ThreadPost[] }): string {
  const body = posts.map(post => {
    const blog = escapeHtml(post.blog ?? 'Deleted blog')
    const words = post.own ?? post.text
    const none = `No words in this post.${post.url ? ` ${link(post.url, 'Open it on Tumblr.')}` : ''}`
    const entry = post.mine
      ? `<article><h2>${link(post.url, blog)}</h2><p class="words">${words ? escapeHtml(words) : none}</p></article>`
      : `<p>${link(post.url, `Post by ${blog}`)}</p>${words ? '' : `\n<p>${none}</p>`}`
    return (post.gapBefore ? "<p>Some posts here couldn't be read.</p>\n" : '') + entry
  }).join('\n')
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark}body{max-width:68ch;margin:0 auto;padding:24px 16px;font:17px/1.6 Georgia,serif;overflow-wrap:anywhere}h1{line-height:1.2}h2{margin:32px 0 0;font-size:15px}.words{white-space:pre-wrap}</style>
<h1>${escapeHtml(title)}</h1>
<p>Your replies as ${escapeHtml(characterName)}, with links to your partner's.</p>
${body}
</html>
`
}
