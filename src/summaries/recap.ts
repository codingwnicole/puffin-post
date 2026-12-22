import type { Chain } from './chain'

/** The recap in thread details: quotes and a count, no AI. Read from Tumblr each time and never stored, because its API terms limit keeping post content to three days. */
export interface Recap { posts: number; gaps: boolean; opening: Quote | null; latest: Quote[] }
/** `blog` is null for a blog that no longer exists. */
export interface Quote { blog: string | null; text: string }

const MAX = 280, WRITERS = 4

/** The start of a post, cut at a word. */
export function opening(text: string): string {
  const flat = text.trim().replace(/\s*\n\s*/g, '\n')
  return flat.length <= MAX ? flat : `${flat.slice(0, MAX).replace(/\s+\S*$/, '')}…`
}
/** The last two lines of a post, or as much of their end as fits. */
export function ending(text: string): string {
  const lines = text.trim().split(/\s*\n\s*/).slice(-2).join('\n')
  return lines.length <= MAX ? lines : `…${lines.slice(-MAX).replace(/^\S*\s+/, '')}`
}

export function buildRecap({ posts, gaps }: Chain): Recap {
  const newest = new Map<string | null, string>()
  // Newest first, so each writer keeps their latest post and a big group thread keeps whoever posted most recently.
  for (const post of posts.slice(1).reverse()) if (!newest.has(post.blog) && newest.size < WRITERS) newest.set(post.blog, post.text)
  const first = posts[0]
  return {
    posts: posts.length, gaps,
    opening: first && !first.gapBefore ? { blog: first.blog, text: opening(first.text) } : null,
    latest: [...newest].reverse().map(([blog, text]) => ({ blog, text: ending(text) })),
  }
}
