import type { Env } from '../worker'
import { createTumblrClient, TumblrRateLimitedError, type TumblrActivity } from '../tumblr/client'
import { decryptToken } from '../tumblr/oauth'
import { refreshBlogList } from '../tumblr/blog-list'
import { canonicalBlogIdentifier } from '../tumblr/normalize'
import { attributeStarterAuthor, ownedTumblrBlogs } from '../tumblr/blog-identities'
import { latestOwnReplies, refreshStarterBranches, type RefreshBranch } from '../tumblr/refresh'
import { prepareOwnReplyActivity } from '../db/repositories/branches'
import { sendWorkspacePush } from '../routes/push'
import { redact } from '../shared/redact'
import { extractDirectReplyText } from '../tumblr/thread-parser'
import { isGone } from '../summaries/chain'

export interface RefreshBatchResult { selected: number; refreshed: number; failed: number; skipped?: number; fetchesUsed?: number; d1Used?: number; rateLimited?: boolean; busy?: boolean }

// Trim a reply's preview to at most 500 chars, breaking on a word boundary so
// a stored excerpt never ends mid-word. Returns null for empty input.
export function replyExcerpt(preview: string | null | undefined): string | null {
  const text = (preview ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return null
  if (text.length <= 500) return text
  const cut = text.slice(0, 500)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()
}

// Tumblr's API agreement: don't keep post text over three days without reading it again. Previews are
// re-read from two days on, and anything not re-read in time is cleared (an hour early, since the cron runs every 30 min).
const PREVIEW_REREAD_MS = 48 * 3_600_000
const PREVIEW_MAX_AGE_MS = 71 * 3_600_000
// ponytail: re-reads get at most a seventh of a run's fetches, so checking whose turn it is comes first. At the default
// 30 that is 4 a run, enough for about 380 active threads; past that, older previews go blank until their turn.
const PREVIEW_REREAD_SHARE = 7

/** Clears every preview not read from Tumblr in the last three days: archived threads, disconnected accounts, missed runs. */
export function clearOldPreviews(db: D1Database, now: Date) {
  return db.prepare(`UPDATE reply_branches SET latest_reply_excerpt=NULL,latest_reply_read_at=NULL,latest_reply_source='unresolved',latest_reply_confidence='none'
    WHERE latest_reply_excerpt IS NOT NULL AND (latest_reply_read_at IS NULL OR latest_reply_read_at < ?)`)
    .bind(new Date(now.getTime() - PREVIEW_MAX_AGE_MS).toISOString()).run()
}
interface RefreshTarget { leadsCharacter: number; id: string; workspaceId: string; characterId: string; blogIdentifier: string; connectionId: string; tokenEncrypted: string; tokenSecretEncrypted: string }
interface StarterRow { id: string; characterId: string; rootPostId: string; rootBlogId: string; archived: number; starterAuthorStatus: 'user'|'partner'|'unresolved'; threadRootResolved: number }
interface BranchRow extends RefreshBranch { starterId: string; lastRefreshAt: string | null; partnerId: string | null; partnerBlogUuid: string | null; lastPoster: string | null; previewDue: number }

// Cloudflare free plan: 50 fetch subrequests per invocation AND a SEPARATE
// 1,000 for Cloudflare services (D1). Sized independently: fetches default to
// 30 (sendDuePushes shares the invocation with its own fetches, so hold back)
// and D1 gets its own internal cap of 800 (headroom under 1,000). Override the
// fetch budget via env REFRESH_FETCH_BUDGET (paid plans); the owner can raise
// the ceiling without a code change.
const SUBREQUEST_BUDGET = 30
const D1_BUDGET_LIMIT = 800
// ponytail: ceiling is up to 60 blogs per run x 2 runs/hour (cron every 30 min), bounded
// by the fetch budget, not D1. The hard outside limit is Tumblr's documented 1,000 calls/hour
// and 5,000/day per consumer key, shared by every user and interactive use: 48 runs/day x
// budget must stay well under that (REFRESH_FETCH_BUDGET=60 is ~2,880/day). Higher needs
// Tumblr to raise the app's limit on request. Upgrade path if a single invocation must do more:
// Cloudflare Queues fan-out per connection, so each workspace's due blogs run
// as independent jobs.
function readFetchBudget(env: Env, explicit?: number): number {
  if (explicit !== undefined) return Math.max(1, Math.min(900, explicit))
  const raw = env.REFRESH_FETCH_BUDGET
  const parsed = raw === undefined || raw === '' ? NaN : Number(raw)
  const value = Number.isFinite(parsed) ? Math.floor(parsed) : SUBREQUEST_BUDGET
  return Math.max(1, Math.min(900, value))
}
// The target and starter loops stop with this many subrequests still free, so
// the per-target write batch (1) and the scheduler-state batch (1) always fit.
const FINAL_WRITE_HEADROOM = 2

// Counts every outbound fetch and every D1 statement in the run. The two pools
// are independent (see above); remaining() is the smaller pool left, so a run
// can't overdraw either.
class SubrequestBudget {
  private d1 = 0
  private fetches = 0
  constructor(private readonly cap: number) {}
  remaining(): number { return Math.max(0, Math.min(this.cap - this.fetches, D1_BUDGET_LIMIT - this.d1)) }
  consumeD1(): void { this.d1 += 1 }
  consume(): void { this.fetches += 1 }
  used(): { fetches: number; d1: number } { return { fetches: this.fetches, d1: this.d1 } }
}

// Wraps a D1Database so every D1 statement (run/all/first/batch) consumes one
// D1 subrequest. prepare() is free in D1 — only executing a statement counts.
// bind() returns a wrapped statement too, so a bound query (.bind().all()) is
// counted when it runs; batch() unwraps to the raw statements and counts once.
function countingDB(db: D1Database, budget: SubrequestBudget): D1Database {
  const wrap = (stmt: any): any => ({
    raw: stmt,
    bind: (...args: unknown[]) => wrap(stmt.bind(...args)),
    run: async (...args: unknown[]) => { budget.consumeD1(); return stmt.run(...args) },
    all: async (...args: unknown[]) => { budget.consumeD1(); return stmt.all(...args) },
    first: async (...args: unknown[]) => { budget.consumeD1(); return stmt.first(...args) },
  })
  const prepare = (sql: string): D1PreparedStatement => wrap(db.prepare(sql))
  return { ...db, prepare, batch: (stmts: D1PreparedStatement[]) => { budget.consumeD1(); return db.batch(stmts.map(s => (s as any).raw ?? s)) } } as unknown as D1Database
}

/** Partners rename their blogs often. Notes carry each blog's permanent uuid: learn a partner's
 * uuid the first time it appears under the tracked name, and when that uuid later shows up under a
 * new name, follow it (for this run's turn detection, and in the partners table). */
function followPartnerRenames(branches: BranchRow[], activities: TumblrActivity[], writes: D1PreparedStatement[], db: D1Database, workspaceId: string) {
  for (const branch of branches) {
    if (!branch.partnerId || !branch.partnerBlogIdentifier) continue
    if (!branch.partnerBlogUuid) {
      const seen = activities.find(activity => activity.blogIdentifier === branch.partnerBlogIdentifier && activity.blogUuid)
      if (!seen) continue
      branch.partnerBlogUuid = seen.blogUuid!
      writes.push(db.prepare('UPDATE partners SET blog_uuid=? WHERE workspace_id=? AND id=? AND blog_uuid IS NULL').bind(seen.blogUuid, workspaceId, branch.partnerId))
      continue
    }
    const renamed = activities.filter(activity => activity.blogUuid === branch.partnerBlogUuid && activity.blogIdentifier !== branch.partnerBlogIdentifier)
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp))[0]
    if (!renamed) continue
    const oldName = branch.partnerBlogIdentifier
    // Another partner row may already hold the new name (the writer added a thread after the rename):
    // then the table keeps both, and this run still matches by uuid.
    writes.push(db.prepare('UPDATE OR IGNORE partners SET blog_identifier=?, display_label=CASE WHEN display_label=? THEN ? ELSE display_label END WHERE workspace_id=? AND id=?')
      .bind(renamed.blogIdentifier, oldName, renamed.blogIdentifier, workspaceId, branch.partnerId))
    for (const other of branches) if (other.partnerId === branch.partnerId) other.partnerBlogIdentifier = renamed.blogIdentifier
  }
}

export async function runRefreshBatch(env: Env, now: Date, limit: number, options: { fetchBudget?: number; targetLimit?: number; runId?: string; workspaceId?: string } = {}): Promise<RefreshBatchResult> {
  // workspaceId: a writer's "Check now" refreshes only their own blogs; the cron passes none and sweeps everyone.
  // Overlap guard: the caller (the scheduled handler) supplies a run id that
  // identifies the invocation. A second scheduled batch for the same workspace
  // while the first is still running sees the live lock and bails out, so the
  // same blog is never refreshed twice in one window. The lock is released by
  // the finishing run (or expires once started_at ages past 10 min).
  // ponytail: one global lock (any unfinished run younger than 10 min blocks); per-connection locks if runs ever need to overlap.
  const runId = options.runId ?? crypto.randomUUID()
  const staleBefore = new Date(now.getTime() - 10 * 60_000).toISOString()
  const claimed = await env.DB.prepare('INSERT INTO refresh_runs (id,started_at,finished_at) SELECT ?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM refresh_runs WHERE finished_at IS NULL AND started_at > ?)').bind(runId, now.toISOString(), staleBefore).run()
  if (!claimed.meta.changes) return { selected: 0, refreshed: 0, failed: 0, skipped: 0, fetchesUsed: 0, busy: true }
  await env.DB.prepare('DELETE FROM refresh_runs WHERE id<>? AND started_at < ?').bind(runId, new Date(now.getTime() - 86_400_000).toISOString()).run()
  // Declared at function scope so the finally can stamp due/refreshed even if
  // the run throws mid-batch.
  let dueTargets = 0
  let refreshed = 0
  let rateLimited = false
  let retryAfterSecs: number | null = null
  try {
    const fetchBudget = readFetchBudget(env, options.fetchBudget)
    const budget = new SubrequestBudget(fetchBudget)
  const db = countingDB(env.DB, budget)
  // Honor a Retry-After from a previous run: Tumblr told us not to start another
  // run before this timestamp, so bail before doing any work.
  const rateLimitedUntil = (await db.prepare('SELECT rate_limited_until AS until FROM refresh_scheduler_state WHERE id=1').first<{ until: string | null }>())?.until ?? null
  if (rateLimitedUntil && Date.parse(rateLimitedUntil) > now.getTime()) {
    return { selected: 0, refreshed: 0, failed: 0, skipped: 0, fetchesUsed: 0, d1Used: budget.used().d1, rateLimited: true }
  }
  const effectiveLimit = Math.max(1, Math.min(limit, options.targetLimit ?? limit))
  // Fairness across strangers: rank each workspace's targets by staleness (never-tried first,
  // then oldest last attempt), then take rank 1 of every workspace before anyone's rank 2.
  // Within a round the stalest blog leads, so a workspace with 200 blogs cannot starve a
  // 1-blog user, and every blog inside a big workspace still comes up in turn.
  // ponytail: up to 60 targets per run, bounded by the fetch budget; see the ceiling note above.
  const candidates = await db.prepare(`SELECT id, leadsCharacter, workspaceId, characterId, blogIdentifier, connectionId, tokenEncrypted, tokenSecretEncrypted, totalDue FROM (
    SELECT cb.id, cb.workspace_id AS workspaceId, cb.character_id AS characterId, cb.blog_identifier AS blogIdentifier, tc.id AS connectionId,
      tc.token_encrypted AS tokenEncrypted, tc.token_secret_encrypted AS tokenSecretEncrypted,
      COALESCE(rc.last_attempt_at, '') AS lastAttempt,
      -- The lead is the lowest-id blog that can run now: a disconnected or backing-off first blog must not strand the character's threads.
      cb.id = (SELECT MIN(x.id) FROM character_blogs x JOIN tumblr_connections xt ON xt.workspace_id=x.workspace_id AND xt.id=x.tumblr_connection_id
        LEFT JOIN refresh_cursors xr ON xr.workspace_id=x.workspace_id AND xr.character_blog_id=x.id
        WHERE x.workspace_id=cb.workspace_id AND x.character_id=cb.character_id AND xt.status='active' AND (xr.next_retry_at IS NULL OR xr.next_retry_at <= ?)) AS leadsCharacter,
      ROW_NUMBER() OVER (PARTITION BY cb.workspace_id ORDER BY COALESCE(rc.last_attempt_at, ''), cb.id) AS rn,
      COUNT(*) OVER () AS totalDue
    FROM character_blogs cb
    JOIN characters c ON c.workspace_id=cb.workspace_id AND c.id=cb.character_id
    JOIN tumblr_connections tc ON tc.workspace_id=cb.workspace_id AND tc.id=cb.tumblr_connection_id
    LEFT JOIN refresh_cursors rc ON rc.workspace_id=cb.workspace_id AND rc.character_blog_id=cb.id
    WHERE c.state='active' AND tc.status='active'
      AND (rc.next_retry_at IS NULL OR rc.next_retry_at <= ?)
      AND (? IS NULL OR cb.workspace_id = ?)
  ) ORDER BY rn, lastAttempt, id LIMIT ?`).bind(now.toISOString(), now.toISOString(), options.workspaceId ?? null, options.workspaceId ?? null, effectiveLimit).all<RefreshTarget & { totalDue: number }>()
  const selected = candidates.results
  dueTargets = selected[0]?.totalDue ?? 0
  const connectedMetadataRows = await db.prepare("SELECT id, workspace_id AS workspaceId, account_metadata_json AS metadata FROM tumblr_connections WHERE status='active'").all<{id:string;workspaceId:string;metadata:string}>()
  const ownedBlogsByWorkspace = new Map<string, ReturnType<typeof ownedTumblrBlogs>>()
  const indexOwnedBlogs = () => {
    const metadataByWorkspace = new Map<string, string[]>()
    for (const row of connectedMetadataRows.results) {
      const list = metadataByWorkspace.get(row.workspaceId) ?? []
      list.push(row.metadata)
      metadataByWorkspace.set(row.workspaceId, list)
    }
    ownedBlogsByWorkspace.clear()
    for (const [workspaceId, metadata] of metadataByWorkspace) ownedBlogsByWorkspace.set(workspaceId, ownedTumblrBlogs(metadata))
  }
  indexOwnedBlogs()
  // Accounts whose blog list was re-read this run after Tumblr stopped recognising one of their blogs.
  const blogListsReread = new Set<string>()
  let failed = 0, skipped = 0
  // A starter already refreshed through one target's blog is skipped for later
  // targets of the same character (main blog + sideblogs), so every thread's
  // notes are fetched once per run. Mentions are NOT deduped: each blog has
  // its own notification feed.
  const doneStarterIds = new Set<string>()
  // A blog shared by several muses has one notification feed: read it once per run.
  const feedsRead = new Set<string>()
  // One summary push per workspace per run: collect counts here, send once
  // after the target loop, and count its cost against the budget.
  const summary = new Map<string, { tagCount: number; replyCount: number }>()
  // One getPost per distinct latest reply across the whole run: a reply shared
  // by several branches (same starter root) is fetched once, not per branch.
  const excerptCache = new Map<string, string | null>()
  let previewRereadsLeft = Math.floor(fetchBudget / PREVIEW_REREAD_SHARE)
  // Threads whose character has no blog on an active connection (a brand-new
  // muse, or one written from the primary blog without an assignment) would
  // never be checked. They ride along with the first target of their workspace.
  const unassignedDone = new Set<string>()
  for (const target of selected) {
    if (budget.remaining() <= FINAL_WRITE_HEADROOM) { skipped++; continue }
    try {
      const client = createTumblrClient({ consumerKey: env.TUMBLR_CONSUMER_KEY, consumerSecret: env.TUMBLR_CONSUMER_SECRET,
        token: await decryptToken(target.tokenEncrypted, env.TOKEN_ENCRYPTION_KEY), tokenSecret: await decryptToken(target.tokenSecretEncrypted, env.TOKEN_ENCRYPTION_KEY),
        budget })
      const characterBlogs = () => db.prepare('SELECT blog_identifier AS blogIdentifier FROM character_blogs WHERE workspace_id=? AND character_id=?').bind(target.workspaceId, target.characterId).all<{ blogIdentifier: string }>()
      let assignedBlogs = new Set((await characterBlogs()).results.map(blog => canonicalBlogIdentifier(blog.blogIdentifier)))
      // Posts Tumblr says were just reblogged or replied to: those threads are checked first.
      const signals = new Set<string>()
      const feedKey = `${target.connectionId}:${canonicalBlogIdentifier(target.blogIdentifier)}`
      if (!feedsRead.has(feedKey)) try {
        feedsRead.add(feedKey)
        const feed = await client.getNotifications(target.blogIdentifier)
        for (const item of feed) if (item.type.startsWith('reblog') || item.type === 'reply' || item.type === 'conversational_note') {
          if (item.postId) signals.add(item.postId)
          if (item.targetPostId) signals.add(item.targetPostId)
        }
        const mentions = feed.filter(item => ['mention', 'mention_in_post', 'mention_in_reply', 'user_mention', 'note_mention'].includes(item.type))
        // Dedupe mentions once, then create per-member unread cues for members
        // whose in-app activity preferences allow them.
        if (mentions.length) {
          const stmts = mentions.map(mention => db.prepare('INSERT INTO activity_notification_deliveries (workspace_id,notification_key,created_at) VALUES (?,?,?) ON CONFLICT(workspace_id,notification_key) DO NOTHING RETURNING notification_key')
            .bind(target.workspaceId, `mention:${target.blogIdentifier}:${mention.id}`, now.toISOString()))
          const results = await db.batch(stmts)
          const newKeys = results.flatMap(result => ((result.results ?? []) as Array<{ notification_key?: string }>).map(row => row.notification_key).filter((key): key is string => Boolean(key)))
          const created = newKeys.length
          if (created) {
            const recipients = await db.prepare(`SELECT m.user_id AS userId FROM memberships m LEFT JOIN notification_preferences p ON p.workspace_id=m.workspace_id AND p.user_id=m.user_id
              WHERE m.workspace_id=? AND COALESCE(p.in_app_enabled,1)=1 AND COALESCE(p.notify_activity,1)=1`).bind(target.workspaceId).all<{userId:string}>()
            const createdAt = now.toISOString()
            if (recipients.results.length) await db.batch(newKeys.flatMap(key => recipients.results.map(recipient => db.prepare(`INSERT INTO user_activity_notifications (workspace_id,user_id,notification_key,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING`)
              .bind(target.workspaceId, recipient.userId, key, createdAt))))
            const counts = summary.get(target.workspaceId) ?? { tagCount: 0, replyCount: 0 }
            summary.set(target.workspaceId, { tagCount: counts.tagCount + created, replyCount: counts.replyCount })
          }
        }
      } catch (feedError) {
        if (feedError instanceof TumblrRateLimitedError) throw feedError
        // Activity notifications are optional; thread refresh must still succeed. But Tumblr not
        // knowing one of the writer's own blogs usually means it was renamed: re-read the account's
        // blog list (one call, once per account per run) so assignments, threads and "is this
        // reply mine" follow the new name from this run on, without opening the Connections page.
        if (feedError instanceof Error && /\((403|404)\)/.test(feedError.message) && !blogListsReread.has(target.connectionId) && budget.remaining() > FINAL_WRITE_HEADROOM + 1) {
          blogListsReread.add(target.connectionId)
          const account = connectedMetadataRows.results.find(row => row.id === target.connectionId)
          if (account) try {
            account.metadata = await refreshBlogList(db, target.workspaceId, { id: account.id, account_metadata_json: account.metadata }, client, now)
            indexOwnedBlogs()
            assignedBlogs = new Set((await characterBlogs()).results.map(blog => canonicalBlogIdentifier(blog.blogIdentifier)))
          } catch (listError) {
            if (listError instanceof TumblrRateLimitedError) throw listError
            /* Keep the last known list; the blog's own refresh reports any lasting problem. */
          }
        }
      }
      // Every active starter's branches in ONE query, stalest branch first so
      // each run reaches different threads.
      const branches = await db.prepare(`SELECT b.id, b.starter_id AS starterId, b.latest_post_id AS latestPostId, b.status, b.status_manual_override_at AS statusManualOverrideAt,
          b.archived_at AS archivedAt,
          b.last_refresh_at AS lastRefreshAt, b.last_poster AS lastPoster,
          -- No read time means never read or cleared; a read time with no text means the post has none, or is gone.
          (b.latest_post_id IS NOT NULL AND b.last_poster IS NOT NULL AND b.archived_at IS NULL AND b.status<>'archived' AND s.archived=0
            AND (b.latest_reply_read_at IS NULL OR b.latest_reply_excerpt IS NOT NULL AND b.latest_reply_read_at < ?)) AS previewDue,
          p.blog_identifier AS partnerBlogIdentifier, p.id AS partnerId, p.blog_uuid AS partnerBlogUuid
        FROM reply_branches b LEFT JOIN partners p ON p.workspace_id=b.workspace_id AND p.id=b.partner_id
        JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id
        WHERE b.workspace_id=? AND s.source='tumblr'
        ORDER BY b.last_refresh_at IS NULL DESC, b.last_refresh_at ASC, b.id ASC`).bind(new Date(now.getTime() - PREVIEW_REREAD_MS).toISOString(), target.workspaceId).all<BranchRow>()
      const includeUnassigned = !unassignedDone.has(target.workspaceId)
      unassignedDone.add(target.workspaceId)
      // The thread root, not the post the writer happened to paste: notes, turn
      // rules and starter attribution all describe the original starter.
      // Manual scenes have no Tumblr post to read.
      const starterRows = await db.prepare(`SELECT s.id, s.character_id AS characterId, COALESCE(s.thread_root_id, s.root_post_id) AS rootPostId, COALESCE(s.thread_root_blog_id, s.root_blog_id) AS rootBlogId,
          s.archived, s.starter_author_status AS starterAuthorStatus, s.thread_root_resolved AS threadRootResolved
        FROM starters s WHERE s.workspace_id=? AND s.root_blog_id<>'manual' AND COALESCE(s.thread_root_blog_id, '')<>'manual'
          AND (s.character_id=? OR (?=1 AND EXISTS (SELECT 1 FROM characters c WHERE c.workspace_id=s.workspace_id AND c.id=s.character_id AND c.state='active')
            AND NOT EXISTS (SELECT 1 FROM character_blogs cb JOIN tumblr_connections tc ON tc.workspace_id=cb.workspace_id AND tc.id=cb.tumblr_connection_id
              WHERE cb.workspace_id=s.workspace_id AND cb.character_id=s.character_id AND tc.status='active')))`)
        .bind(target.workspaceId, target.characterId, includeUnassigned ? 1 : 0).all<StarterRow>()
      const branchesByStarter = new Map<string, BranchRow[]>()
      for (const branch of branches.results) {
        const list = branchesByStarter.get(branch.starterId) ?? []
        list.push(branch)
        branchesByStarter.set(branch.starterId, list)
      }
      // Threads with a fresh reblog/reply signal first, then stalest branch first (NULLs first), so
      // each run reaches different threads. A character's threads are refreshed only through its
      // first blog (main blog + sideblogs share them), so a 3-blog character costs the same as a
      // 1-blog one; its other blogs still read their own notification feeds.
      // ponytail: signals only steer the blog whose feed was read in this target; sideblog signals
      // wait for the stalest-first sweep. Store signals per character if that delay ever matters.
      const signalled = (row: StarterRow & { branches: BranchRow[] }) => signals.has(row.rootPostId) || row.branches.some(branch => branch.latestPostId !== null && signals.has(branch.latestPostId)) ? 0 : 1
      const starters = starterRows.results
        .filter(row => branchesByStarter.has(row.id) && (row.characterId !== target.characterId || target.leadsCharacter))
        .map(row => ({ ...row, branches: branchesByStarter.get(row.id)! }))
        .sort((a, b) => {
          const aStale = a.branches[0].lastRefreshAt ? Date.parse(a.branches[0].lastRefreshAt) : 0
          const bStale = b.branches[0].lastRefreshAt ? Date.parse(b.branches[0].lastRefreshAt) : 0
          return signalled(a) - signalled(b) || aStale - bStale
        })
      // All writes for this target go out in ONE batch (one subrequest).
      const writes: D1PreparedStatement[] = []
      let starterAborted = false
      for (const starter of starters) {
        if (doneStarterIds.has(starter.id)) continue
        if (budget.remaining() <= FINAL_WRITE_HEADROOM) { starterAborted = true; break }
        const root = canonicalBlogIdentifier(starter.rootBlogId)
        const ownedBlogs = ownedBlogsByWorkspace.get(target.workspaceId) ?? ownedTumblrBlogs([])
        // Every blog on the writer's connected accounts is theirs, plus the character's own assignments.
        // A reply from the primary blog or another sideblog still counts as the writer's reply.
        const starterAssigned = starter.characterId === target.characterId ? assignedBlogs : new Set<string>()
        const writerBlogs = [...new Set([...ownedBlogs.identifiers, ...starterAssigned])]
        const rootMatchesConnectedAccount = ownedBlogs.identifiers.has(root)
        let rootAuthorIsUser = starter.starterAuthorStatus === 'user' || Boolean(starter.threadRootResolved && rootMatchesConnectedAccount)
        if (starter.threadRootResolved && rootMatchesConnectedAccount && starter.starterAuthorStatus !== 'user') {
          const attribution = attributeStarterAuthor({ rootBlogIdentifier:root, rootResolved:Boolean(starter.threadRootResolved), rootPostAvailable:false, ownedBlogs })
          if (attribution.status === 'user') {
            writes.push(db.prepare(`UPDATE starters SET starter_author_status='user',starter_author_blog_id=?,starter_author_blog_uuid=?,starter_author_source=?,starter_author_confidence='high',starter_author_evidence=?,starter_author_checked_at=? WHERE workspace_id=? AND id=? AND starter_author_status<>'user'`)
              .bind(attribution.blogIdentifier, attribution.blogUuid, attribution.source, attribution.evidence, now.toISOString(), target.workspaceId, starter.id))
          }
        } else if (starter.starterAuthorStatus === 'unresolved' && starter.threadRootResolved && budget.remaining() > FINAL_WRITE_HEADROOM + 1) {
          // A prior import may have seen a Tumblr outage while resolving the
          // root. Retry that root on a later sync so a confirmed external author
          // can be recorded, while preserving unresolved state on another miss.
          try {
            await client.getPost(root, starter.rootPostId)
            const attribution = attributeStarterAuthor({ rootBlogIdentifier:root, rootResolved:true, rootPostAvailable:true, ownedBlogs })
            if (attribution.status !== 'unresolved') {
              rootAuthorIsUser = attribution.status === 'user'
              writes.push(db.prepare(`UPDATE starters SET starter_author_status=?,starter_author_blog_id=?,starter_author_blog_uuid=?,starter_author_source=?,starter_author_confidence=?,starter_author_evidence=?,starter_author_checked_at=? WHERE workspace_id=? AND id=? AND starter_author_status='unresolved'`)
                .bind(attribution.status, attribution.blogIdentifier, attribution.blogUuid, attribution.source, attribution.confidence, attribution.evidence, now.toISOString(), target.workspaceId, starter.id))
            }
          } catch (rootError) {
            if (rootError instanceof TumblrRateLimitedError) throw rootError
            if (rootError instanceof Error && rootError.message === 'Subrequest budget exhausted') { starterAborted = true; break }
            if (rootError instanceof Error && /\((401|403)\)/.test(rootError.message)) throw rootError
          }
        }
        // One notes call per starter root post, shared by every branch of that
        // starter; skipped when the budget is spent.
        let activities: Awaited<ReturnType<typeof client.getThreadActivity>> = []
        try {
          activities = await client.getThreadActivity(root, starter.rootPostId)
        } catch (starterErr) {
          if (starterErr instanceof TumblrRateLimitedError) {
            // Tumblr answered 429: an app-wide limit, not this blog's fault.
            // Stop the whole run, keep the work already done, and do not count
            // it as a failure for the blog.
            rateLimited = true
            retryAfterSecs = starterErr.retryAfterSecs
            starterAborted = true
            break
          }
          // A rejected token is the blog's problem, not one thread's: hand it to the
          // blog-level catch so the blog backs off instead of retrying every run.
          if (starterErr instanceof Error && /\((401|403)\)/.test(starterErr.message)) throw starterErr
          // Budget exhaustion inside the starter loop is a clean partial stop:
          // no refresh_error, and the next run resumes at this starter.
          if (starterErr instanceof Error && starterErr.message === 'Subrequest budget exhausted') { starterAborted = true; break }
          // A single starter's notes call failing should not sink the whole
          // target: stamp the branches and move on to the next starter.
          failed++
          const message = starterErr instanceof Error ? starterErr.message.slice(0, 500) : 'Tumblr refresh failed'
          for (const branch of starter.branches) {
            writes.push(db.prepare('UPDATE reply_branches SET refresh_error=?,last_refresh_at=? WHERE workspace_id=? AND id=?')
              .bind(message, now.toISOString(), target.workspaceId, branch.id))
          }
          continue
        }
        // Branches the apply callback updates get a full write (status,
        // latest_post_id, last_refresh_at, etc.); branches with no new
        // activity only get a last_refresh_at stamp so the stalest-first
        // ordering reaches each thread across runs.
        const updatedBranchIds = new Set<string>()
        followPartnerRenames(starter.branches, activities, writes, db, target.workspaceId)
        // An older own reply can surface in the notes even when the branch's
        // latest post is unchanged. Record it independently of turn updates.
        for (const branch of starter.branches) {
          if (!branch.partnerBlogIdentifier) continue
          const replies = latestOwnReplies({ ownedBlogs: ownedBlogs.identifiers, assignedBlogs: starterAssigned,
            rootBlog: root, partnerBlog: branch.partnerBlogIdentifier, activities })
          if (replies.size) writes.push(prepareOwnReplyActivity(db, target.workspaceId, branch.id, replies))
        }
        await refreshStarterBranches({ workspaceId: target.workspaceId, starterId: starter.id, rootBlogIdentifier: root, rootAuthorIsUser, ownBlogIdentifiers: writerBlogs, branches: starter.branches, activities, now }, async (branch, activity, status) => {
          updatedBranchIds.add(branch.id)
          const starterArchived = starter.archived === 1
          const branchArchived = Boolean(branch.archivedAt) || branch.status === 'archived'
          // A manual "Your turn"/"Their turn" choice holds only until Tumblr
          // activity newer than it arrives; then the detected status wins and
          // the override clears. Otherwise the manual status is preserved.
          const overrideWins = branchArchived || branch.statusManualOverrideAt !== null && !(activity.timestamp > branch.statusManualOverrideAt)
          const finalStatus = branchArchived ? branch.status : overrideWins ? branch.status : status
          const clearedOverride = !branchArchived && branch.statusManualOverrideAt !== null && !overrideWins
          // The notes carry no text; fetch the reply post once per distinct post
          // (cached) to read its preview. A failure never sinks the refresh — the
          // branch still records the new reply, just without an excerpt.
          let excerpt = excerptCache.get(activity.postId)
          if (excerpt === undefined && budget.remaining() > FINAL_WRITE_HEADROOM + 1) { // ponytail: never spend the final-write headroom on an excerpt
            try {
              const reply = await client.getPost(activity.blogIdentifier, activity.postId)
              excerpt = replyExcerpt(extractDirectReplyText(reply.voices, activity.blogIdentifier))
            } catch (e) { if (e instanceof TumblrRateLimitedError) throw e; if (isGone(e)) excerpt = null }
            if (excerpt !== undefined) excerptCache.set(activity.postId, excerpt)
          }
          writes.push(
            db.prepare(`UPDATE reply_branches SET latest_post_id=?,last_poster=?,last_activity_at=?,latest_reply_excerpt=?,latest_reply_read_at=?,latest_reply_source=?,latest_reply_confidence=?,latest_reply_evidence=?,last_refresh_at=?,refresh_error=NULL,status=?,status_manual_override_at=? WHERE workspace_id=? AND id=?`)
              .bind(activity.postId, activity.blogIdentifier, activity.timestamp, excerpt ?? null, excerpt ? now.toISOString() : null, excerpt ? 'structured_metadata' : 'unresolved', excerpt ? 'high' : 'none', `Post ${activity.postId} by ${activity.blogIdentifier}`, now.toISOString(), finalStatus, clearedOverride ? null : branch.statusManualOverrideAt, target.workspaceId, branch.id),
            db.prepare(`INSERT INTO activities (id,workspace_id,starter_id,reply_branch_id,type,actor,source,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
              .bind(crypto.randomUUID(), target.workspaceId, starter.id, branch.id, 'tumblr_reply_detected', activity.blogIdentifier, 'tumblr', JSON.stringify({ postId: activity.postId }), now.toISOString()),
          )
          // Count instead of pushing per branch; one summary push per
          // workspace goes out after the target loop.
          if (!starterArchived && !branchArchived && finalStatus === 'your_turn' && branch.status !== 'your_turn') {
            const counts = summary.get(target.workspaceId) ?? { tagCount: 0, replyCount: 0 }
            summary.set(target.workspaceId, { tagCount: counts.tagCount, replyCount: counts.replyCount + 1 })
          }
        })
        for (const branch of starter.branches) {
          if (!branch.previewDue || updatedBranchIds.has(branch.id)) continue
          const postId = branch.latestPostId!
          let excerpt = excerptCache.get(postId)
          if (excerpt === undefined) {
            if (previewRereadsLeft <= 0 || budget.remaining() <= FINAL_WRITE_HEADROOM + 1) continue
            previewRereadsLeft--
            try {
              const reply = await client.getPost(branch.lastPoster!, postId)
              excerpt = replyExcerpt(extractDirectReplyText(reply.voices, branch.lastPoster!))
            } catch (e) {
              if (e instanceof TumblrRateLimitedError) throw e
              // An outage keeps the old text until it ages out; a deleted post takes its text with it.
              if (!isGone(e)) continue
              excerpt = null
            }
            excerptCache.set(postId, excerpt)
          }
          writes.push(db.prepare('UPDATE reply_branches SET latest_reply_excerpt=?,latest_reply_read_at=?,latest_reply_source=?,latest_reply_confidence=? WHERE workspace_id=? AND id=? AND latest_post_id=?')
            .bind(excerpt, now.toISOString(), excerpt ? 'structured_metadata' : 'unresolved', excerpt ? 'high' : 'none', target.workspaceId, branch.id, postId))
        }
        // Stamp only the branches the apply callback did not already update.
        for (const branch of starter.branches) {
          if (updatedBranchIds.has(branch.id)) continue
          writes.push(db.prepare('UPDATE reply_branches SET last_refresh_at=?,refresh_error=NULL WHERE workspace_id=? AND id=?')
            .bind(now.toISOString(), target.workspaceId, branch.id))
        }
        doneStarterIds.add(starter.id)
      }
      const cursor = db.prepare(`INSERT INTO refresh_cursors (workspace_id,character_blog_id,last_attempt_at,last_successful_refresh_at,last_error,failure_count,next_retry_at)
        VALUES (?,?,?,?,NULL,0,NULL) ON CONFLICT(workspace_id,character_blog_id) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,last_successful_refresh_at=excluded.last_successful_refresh_at,last_error=NULL,failure_count=0,next_retry_at=NULL`)
        .bind(target.workspaceId, target.id, now.toISOString(), now.toISOString())
      // Stamp the blog even when it has no threads, so it rotates behind its siblings. A blog cut
      // short by the budget stays unstamped and goes first next run.
      if (!starterAborted) writes.push(cursor)
      if (writes.length) await db.batch(writes)
      refreshed++
      if (starterAborted) break
    } catch (error) {
      if (error instanceof TumblrRateLimitedError) {
        rateLimited = true
        retryAfterSecs = error.retryAfterSecs
        break
      }
      // Budget exhaustion is a clean partial stop: keep the work already done,
      // write no refresh_error, and leave the rest for the next run.
      if (error instanceof Error && error.message === 'Subrequest budget exhausted') {
        skipped++
        break
      }
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Tumblr refresh failed'
      // Item 3c: one structured log line per failing connection — id + status only,
      // never post text, drafts, or tokens.
      console.warn('refresh failure', { connectionId: target.connectionId, status: redact(message).slice(0, 300) })
      // Exponential backoff: 30 min x 2^(failure_count-1), capped at 24 h. The
      // failing blog is skipped until then; it is not a budget skip and does
      // not affect other blogs or workspaces.
      const previous = (await db.prepare('SELECT failure_count AS count FROM refresh_cursors WHERE workspace_id=? AND character_blog_id=?').bind(target.workspaceId, target.id).first<{ count: number | null }>())?.count ?? 0
      const backoffMs = Math.min(30 * 60_000 * 2 ** previous, 24 * 3_600_000)
      const nextRetryAt = new Date(now.getTime() + backoffMs).toISOString()
      const cursor = db.prepare(`INSERT INTO refresh_cursors (workspace_id,character_blog_id,last_attempt_at,last_error,failure_count,next_retry_at) VALUES (?,?,?,?,1,?)
        ON CONFLICT(workspace_id,character_blog_id) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,last_error=excluded.last_error,failure_count=refresh_cursors.failure_count+1,next_retry_at=excluded.next_retry_at`).bind(target.workspaceId, target.id, now.toISOString(), message, nextRetryAt)
      const branches = db.prepare(`UPDATE reply_branches SET refresh_error=?,last_refresh_at=? WHERE workspace_id=? AND starter_id IN (SELECT id FROM starters WHERE workspace_id=? AND archived=0 AND character_id=(SELECT character_id FROM character_blogs WHERE workspace_id=? AND id=?))`)
        .bind(message, now.toISOString(), target.workspaceId, target.workspaceId, target.workspaceId, target.id)
      await db.batch([cursor, branches])
      failed++
    }
  }
  // Keep reply and activity alerts separate so each category preference is
  // enforced at delivery and a disabled category's content is never bundled.
  for (const [workspaceId, counts] of summary) {
    if (rateLimited) break
    if (budget.remaining() <= FINAL_WRITE_HEADROOM) break
    const categories = ([['replies', counts.replyCount], ['activity', counts.tagCount]] as const).filter(([, count]) => count > 0).map(([category]) => category)
    for (const category of categories) {
      const subCount = (await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE workspace_id=?').bind(workspaceId).first<{ n: number }>())?.n ?? 0
      budget.consumeD1()
      if (budget.remaining() - 1 < subCount) break
      for (let i = 0; i < subCount; i++) budget.consume()
      await sendWorkspacePush(env, workspaceId, category)
    }
  }
  const used = budget.used()
  return { selected: selected.length, refreshed, failed, skipped, fetchesUsed: used.fetches, d1Used: used.d1, rateLimited }
  } finally {
    try {
      // Record the run's rate_limited flag, and — when a 429 was hit — hold the
      // next run off until the Retry-After window (if Tumblr sent one).
      if (rateLimited && retryAfterSecs !== null) {
        {
          const until = new Date(now.getTime() + retryAfterSecs * 1000).toISOString()
          await env.DB.prepare('INSERT INTO refresh_scheduler_state (id,rate_limited_until,updated_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET rate_limited_until=excluded.rate_limited_until,updated_at=excluded.updated_at').bind(until, now.toISOString()).run()
        }
      }
      await env.DB.prepare('UPDATE refresh_runs SET finished_at=?,due=?,refreshed=?,rate_limited=? WHERE id=?')
        .bind(now.toISOString(), dueTargets, refreshed, rateLimited ? 1 : 0, runId).run()
    } catch { /* best effort */ }
  }
}
