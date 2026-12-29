import type { ChainPost, TumblrClient, TumblrPost } from '../tumblr/client'

export interface ChainTarget {
  blog: string; postId: string; rootBlog: string; rootPostId: string
  /** The last post the current summary covers; reading stops there. */
  covered: string | null
  maxFetches: number
  /** Also return posts with no words (pictures, blank reblogs), for showing the thread rather than summarising it. */
  keepEmpty?: boolean
}
/** `continues`: posts holds only what came after `covered`. `gaps`: some posts between these could not be read. */
export interface Chain { posts: ChainPost[]; continues: boolean; gaps: boolean }

/** Deleted, private or renamed. Anything else (5xx, a revoked token) is an outage and must be retried, not recorded as a missing post. */
export function isGone(error: unknown) {
  const status = (error as { status?: number }).status
  return error instanceof Error && error.message === 'Tumblr post not found' && (status === undefined || status === 403 || status === 404 || status === 410)
}

/**
 * The posts of one reply branch, oldest first. A reply usually carries the whole thread in its trail, so this is
 * normally one call. RPers also trim trails: when a post's trail doesn't reach its parent, or doesn't start at the
 * root, the missing part is read from the older post's own trail.
 */
export async function readChain(client: Pick<TumblrClient, 'getPost'>, target: ChainTarget): Promise<Chain> {
  let calls = 1
  const get = async (blog: string, id: string): Promise<TumblrPost | null> => {
    calls += 1
    try { return await client.getPost(blog, id) } catch (error) { if (isGone(error)) return null; throw error }
  }
  // The last call is kept for the starter, so a chain with a hole in it still opens where the story does.
  const canWalk = () => calls < target.maxFetches - 1

  let from = await client.getPost(target.blog, target.postId)
  let posts = [...from.chain!]
  const coveredAt = () => target.covered ? posts.findIndex(post => post.postId === target.covered) : -1
  let needsRoot = false
  while (coveredAt() < 0) {
    const at = posts.findIndex(post => post.postId === from.id)
    const parentInTrail = at > 0 && (posts[at - 1].postId === null || posts[at - 1].postId === from.parentPostId)
    if (from.parentPostId && !parentInTrail) {
      const parent = canWalk() && from.parentBlogIdentifier ? await get(from.parentBlogIdentifier, from.parentPostId) : null
      if (parent) { posts = [...parent.chain!, ...posts.slice(at)]; from = parent; continue }
      posts[at].gapBefore = true
    }
    const oldest = posts[0]
    if (oldest.postId === target.rootPostId || (at === 0 && !from.parentPostId)) break
    const older = at > 0 && oldest.postId && oldest.blog && canWalk() ? await get(oldest.blog, oldest.postId) : null
    if (!older) { needsRoot = true; break }
    posts = [...older.chain!, ...posts.slice(1)]
    from = older
  }
  if (needsRoot) {
    posts[0].gapBefore = true
    const root = await get(target.rootBlog, target.rootPostId)
    if (root) posts = [root.chain!.at(-1)!, ...posts]
  }
  const start = coveredAt()
  const kept: ChainPost[] = []
  let gap = false
  for (const post of posts.slice(start + 1)) {
    gap ||= Boolean(post.gapBefore)
    // Blank reblogs and image-only posts have nothing to summarise.
    if (!post.text && !target.keepEmpty) continue
    kept.push(gap ? { ...post, gapBefore: true } : post)
    gap = false
  }
  return { posts: kept, continues: start >= 0, gaps: gap || kept.some(post => post.gapBefore) }
}
