import { blogMetadata, type TumblrClient } from './client'
import { updateAutoTitles } from '../db/repositories/titles'

export const BLOG_LIST_MAX_AGE_MS = 10 * 60_000

type Metadata = { blogs?: string[]; uuids?: Record<string, string>; aliases?: Record<string, string>; refreshedAt?: string }

export function blogListAge(accountMetadataJson: string, now: Date): number {
  try {
    const refreshedAt = (JSON.parse(accountMetadataJson) as Metadata).refreshedAt
    const parsed = refreshedAt ? Date.parse(refreshedAt) : NaN
    return Number.isFinite(parsed) ? now.getTime() - parsed : Number.POSITIVE_INFINITY
  } catch { return Number.POSITIVE_INFINITY }
}

/** Re-read an account's blog list so new sideblogs become assignable without reconnecting, and
 * follow renames by Tumblr's permanent blog id: the old name is replaced in this workspace's
 * assignments, threads and partners. Returns the metadata now stored. Throws when Tumblr can't be
 * read; callers decide whether that matters. Used by the Connections page and the background sync,
 * so a renamed sideblog keeps syncing even if the writer never opens Connections. */
export async function refreshBlogList(db: D1Database, workspaceId: string, connection: { id: string; account_metadata_json: string }, client: TumblrClient, now = new Date()): Promise<string> {
  let meta: Metadata = {}
  try { meta = JSON.parse(connection.account_metadata_json) } catch { /* treat as never refreshed */ }
  const next = blogMetadata(await client.getBlogs(), now, meta)
  const writes = [db.prepare('UPDATE tumblr_connections SET account_metadata_json=? WHERE workspace_id=? AND id=?').bind(JSON.stringify(next), workspaceId, connection.id)]
  for (const [uuid, oldName] of Object.entries(meta.uuids ?? {})) {
    const newName = next.uuids[uuid]
    if (!newName || newName === oldName) continue
    writes.push(
      db.prepare('UPDATE character_blogs SET blog_identifier=?, display_label=CASE WHEN display_label=? THEN ? ELSE display_label END WHERE workspace_id=? AND tumblr_connection_id=? AND blog_identifier=?').bind(newName, oldName, newName, workspaceId, connection.id, oldName),
      db.prepare('UPDATE starters SET root_blog_id=? WHERE workspace_id=? AND root_blog_id=?').bind(newName, workspaceId, oldName),
      db.prepare('UPDATE starters SET thread_root_blog_id=? WHERE workspace_id=? AND thread_root_blog_id=?').bind(newName, workspaceId, oldName),
      // Two of the writer's own muses writing together: the renamed one may be a branch's partner.
      db.prepare('UPDATE OR IGNORE partners SET blog_identifier=?, display_label=CASE WHEN display_label=? THEN ? ELSE display_label END WHERE workspace_id=? AND blog_identifier=?').bind(newName, oldName, newName, workspaceId, oldName),
    )
  }
  await db.batch(writes)
  if (writes.length > 1) await updateAutoTitles(db, workspaceId) // a title may show the old blog name
  return JSON.stringify(next)
}
