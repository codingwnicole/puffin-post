// The latest-reply preview on a thread. Tumblr's API agreement: don't keep post text over three days without reading it
// again. Previews are read again when someone opens a page that shows them, from two days on, and cleared at three.
import { TumblrRateLimitedError, type TumblrClient } from './client'
import { extractDirectReplyText } from './thread-parser'
import { replyExcerpt } from '../refresh/runner'
import { isGone } from '../summaries/chain'

/** Most previews one request reads: each is a Tumblr call, and Cloudflare's free plan allows 50 per request. */
export const PREVIEWS_PER_REQUEST = 20
// Tumblr allows 1,000 calls an hour and 5,000 a day for the whole site. The sync uses up to 1,440 a day, so previews
// get 2,000: enough to keep about 4,000 threads fresh for the people looking at them.
export const PREVIEW_READS_PER_HOUR = 400
export const PREVIEW_READS_PER_DAY = 2_000

/** For branches b and starters s. No read time means never read or cleared; a read time with no text means the post has none, or is gone. */
export const PREVIEW_DUE_SQL = `(b.latest_post_id IS NOT NULL AND b.last_poster IS NOT NULL AND b.archived_at IS NULL AND b.status<>'archived' AND s.archived=0
  AND (b.latest_reply_read_at IS NULL OR b.latest_reply_excerpt IS NOT NULL AND b.latest_reply_read_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')))`

export interface DuePreview { id: string; postId: string; blog: string }

/** Reads and saves the given previews. Returns the new text by branch; an outage leaves a branch out, to try again later. A "slow down" from Tumblr is passed on. */
export async function rereadPreviews(db: D1Database, workspaceId: string, client: Pick<TumblrClient, 'getPost'>, due: DuePreview[]) {
  const posts = [...new Map(due.map(branch => [branch.postId, branch])).values()]
  const texts = new Map<string, string | null>()
  let slowDown: unknown
  await Promise.all(posts.map(async ({ blog, postId }) => {
    try { texts.set(postId, replyExcerpt(extractDirectReplyText((await client.getPost(blog, postId)).voices, blog))) }
    catch (error) { if (isGone(error)) texts.set(postId, null); else if (error instanceof TumblrRateLimitedError) slowDown = error }
  }))
  const read = due.filter(branch => texts.has(branch.postId)), at = new Date().toISOString()
  if (read.length) await db.batch(read.map(({ id, postId }) => {
    const text = texts.get(postId)!
    return db.prepare('UPDATE reply_branches SET latest_reply_excerpt=?,latest_reply_read_at=?,latest_reply_source=?,latest_reply_confidence=? WHERE workspace_id=? AND id=? AND latest_post_id=?')
      .bind(text, at, text ? 'structured_metadata' : 'unresolved', text ? 'high' : 'none', workspaceId, id, postId)
  }))
  if (slowDown) throw slowDown
  return Object.fromEntries(read.map(({ id, postId }) => [id, texts.get(postId)!]))
}

/** Clears every preview not read in the last three days (an hour early, since the cron runs every 30 minutes). */
export function clearOldPreviews(db: D1Database, now: Date) {
  return db.prepare(`UPDATE reply_branches SET latest_reply_excerpt=NULL,latest_reply_read_at=NULL,latest_reply_source='unresolved',latest_reply_confidence='none'
    WHERE latest_reply_excerpt IS NOT NULL AND (latest_reply_read_at IS NULL OR latest_reply_read_at < ?)`)
    .bind(new Date(now.getTime() - 71 * 3_600_000).toISOString()).run()
}
