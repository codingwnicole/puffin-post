import type { Env } from '../worker'
import { createTumblrClient, TumblrRateLimitedError } from '../tumblr/client'
import { decryptToken } from '../tumblr/oauth'
import { readChain } from './chain'
import { chunkPosts, estimateNeurons, stepPrompt, SUMMARY_METHOD, SummaryRejectedError, writeStep } from './write'

// Workers AI gives every account 10,000 neurons a day free. Stopping at 9,000 keeps this feature at $0 even on a paid
// Workers plan, where going over is billed instead of refused.
export const DAILY_NEURONS = 9_000
// ponytail: 5 threads and 10 Tumblr calls per 30-minute run (240 threads and 480 calls a day). The refresh shares the
// invocation's 50 fetches and Tumblr's 5,000 calls a day, so raise these only together with those limits.
const THREADS_PER_RUN = 5
const FETCHES_PER_RUN = 10
const FETCHES_PER_THREAD = 6
const CALLS_PER_THREAD = 4
const LEASE_MS = 10 * 60_000

interface DueThread {
  id: string; workspaceId: string; characterId: string; latestPostId: string; latestBlog: string; latestAt: string | null
  rootPostId: string; rootBlog: string; body: string; covered: string | null; postCount: number; gaps: number
}
class DailyCapError extends Error {}

/** Which RP a thread belongs to: its own, or the only one its character is in (the inbox uses the same rule). */
export const THREAD_GROUP_SQL = `COALESCE(s.rp_group_id, (SELECT CASE WHEN COUNT(*)=1 THEN MIN(rgc.group_id) END FROM rp_group_characters rgc WHERE rgc.workspace_id=s.workspace_id AND rgc.character_id=s.character_id))`
/** Nobody can opt in for somebody else, so a workspace with more than one member gets no summaries. */
export const soleMemberSql = (workspaceId: string) => `(SELECT COUNT(*) FROM memberships m WHERE m.workspace_id=${workspaceId})=1`
/** 1 when automatic summaries apply to this thread's account and RP. */
export const SUMMARIES_ON_SQL = `((SELECT w.summaries_on FROM workspaces w WHERE w.id=s.workspace_id)=1 AND ${soleMemberSql('s.workspace_id')} AND NOT EXISTS (SELECT 1 FROM rp_groups sg WHERE sg.workspace_id=s.workspace_id AND sg.summaries_off=1 AND sg.id=${THREAD_GROUP_SQL}))`

/**
 * Write or update "Story so far" for threads with posts it hasn't read. What is due is worked out from the data, so a
 * backlog, a new reply and a retry are all the same query and nothing can be queued twice.
 */
export async function runSummaries(env: Env, now: Date, only?: { workspaceId: string; branchId: string }): Promise<{ written: number; failed: number }> {
  const result = { written: 0, failed: 0 }
  const ai = env.AI, db = env.DB, at = now.toISOString()
  if (!ai) return result
  const hold = await db.prepare('SELECT rate_limited_until AS until FROM refresh_scheduler_state WHERE id=1').first<{ until: string | null }>()
  if (hold?.until && Date.parse(hold.until) > now.getTime()) return result

  // One thread per writer before anyone's second, so a big backlog can't hold up everybody else.
  const due = await db.prepare(`SELECT * FROM (
    SELECT b.id, b.workspace_id AS workspaceId, s.character_id AS characterId, b.latest_post_id AS latestPostId, b.last_poster AS latestBlog, b.last_activity_at AS latestAt,
      COALESCE(s.thread_root_id, s.root_post_id) AS rootPostId, COALESCE(s.thread_root_blog_id, s.root_blog_id) AS rootBlog,
      COALESCE(t.body,'') AS body, t.last_post_id AS covered, COALESCE(t.post_count,0) AS postCount, COALESCE(t.gaps,0) AS gaps,
      ROW_NUMBER() OVER (PARTITION BY b.workspace_id ORDER BY b.last_activity_at DESC, b.id) AS turn
    FROM reply_branches b
    JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id
    JOIN characters c ON c.workspace_id=s.workspace_id AND c.id=s.character_id
    LEFT JOIN thread_summaries t ON t.workspace_id=b.workspace_id AND t.reply_branch_id=b.id
    WHERE (? IS NULL OR (b.workspace_id=? AND b.id=?))
      AND ${SUMMARIES_ON_SQL}
      AND s.source='tumblr' AND s.root_blog_id<>'manual' AND s.archived=0 AND b.archived_at IS NULL AND b.status<>'archived' AND c.state<>'archived'
      AND b.last_poster IS NOT NULL AND b.latest_post_id IS NOT NULL AND b.latest_post_id<>COALESCE(s.thread_root_id, s.root_post_id)
      AND (t.last_post_id IS NULL OR t.last_post_id<>b.latest_post_id)
      AND COALESCE(t.off,0)=0 AND t.edited_at IS NULL AND (t.next_attempt_at IS NULL OR t.next_attempt_at<=?)
      AND EXISTS (SELECT 1 FROM tumblr_connections tc WHERE tc.workspace_id=b.workspace_id AND tc.status='active')
  ) ORDER BY turn, latestAt DESC LIMIT ?`)
    .bind(only?.branchId ?? null, only?.workspaceId ?? null, only?.branchId ?? null, at, THREADS_PER_RUN).all<DueThread>()

  let fetches = FETCHES_PER_RUN
  const budget = { remaining: () => fetches, consume: () => { fetches -= 1 } }
  for (const thread of due.results) {
    if (fetches < 1) break
    // Claiming counts the attempt and holds the thread for ten minutes, so two overlapping runs can't both write it.
    const claim = await db.prepare(`INSERT INTO thread_summaries (workspace_id,reply_branch_id,attempts,next_attempt_at) VALUES (?,?,1,?)
      ON CONFLICT (workspace_id,reply_branch_id) DO UPDATE SET attempts=attempts+1, next_attempt_at=excluded.next_attempt_at
      WHERE off=0 AND edited_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at<=?) RETURNING attempts`)
      .bind(thread.workspaceId, thread.id, new Date(now.getTime() + LEASE_MS).toISOString(), at).first<{ attempts: number }>()
    if (!claim) continue
    try {
      await summariseThread(env, ai, thread, now, budget)
      result.written += 1
    } catch (error) {
      // Not this thread's fault: give the attempt back and end the run.
      const limited = error instanceof TumblrRateLimitedError
      if (limited || error instanceof DailyCapError || (error as Error).message === 'Subrequest budget exhausted') {
        await db.prepare('UPDATE thread_summaries SET attempts=MAX(0,attempts-1), next_attempt_at=NULL WHERE workspace_id=? AND reply_branch_id=?').bind(thread.workspaceId, thread.id).run()
        if (limited) await db.prepare('INSERT INTO refresh_scheduler_state (id,rate_limited_until,updated_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET rate_limited_until=excluded.rate_limited_until,updated_at=excluded.updated_at')
          .bind(new Date(now.getTime() + error.retryAfterSecs * 1000).toISOString(), at).run()
        break
      }
      result.failed += 1
      const reason = error instanceof SummaryRejectedError ? `rejected: ${error.message}` : (error as Error).message === 'Tumblr post not found' ? 'tumblr' : 'failed'
      // The same wait as the Tumblr refresh: 30 minutes, doubling, a day at most.
      const wait = Math.min(24 * 60, 30 * 2 ** Math.min(claim.attempts - 1, 6)) * 60_000
      await db.prepare('UPDATE thread_summaries SET next_attempt_at=?, last_error=? WHERE workspace_id=? AND reply_branch_id=?')
        .bind(new Date(now.getTime() + wait).toISOString(), reason, thread.workspaceId, thread.id).run()
      // The reason only: an error message could carry a token or story text.
      console.warn('Thread summary failed', { reason, attempts: claim.attempts })
    }
  }
  return result
}

/** A Tumblr client for one thread, or null when the workspace has no working connection. */
export async function threadClient(env: Env, workspaceId: string, characterId: string, budget?: { remaining(): number; consume(): void }, postTextLimit?: number) {
  // Prefer the account that owns this character's blog, as the thread import does.
  const access = await env.DB.prepare(`SELECT tc.token_encrypted AS token, tc.token_secret_encrypted AS secret FROM tumblr_connections tc WHERE tc.workspace_id=? AND tc.status='active'
    ORDER BY EXISTS (SELECT 1 FROM character_blogs cb WHERE cb.workspace_id=tc.workspace_id AND cb.tumblr_connection_id=tc.id AND cb.character_id=?) DESC LIMIT 1`)
    .bind(workspaceId, characterId).first<{ token: string; secret: string }>()
  return access && createTumblrClient({ consumerKey: env.TUMBLR_CONSUMER_KEY, consumerSecret: env.TUMBLR_CONSUMER_SECRET,
    token: await decryptToken(access.token, env.TOKEN_ENCRYPTION_KEY), tokenSecret: await decryptToken(access.secret, env.TOKEN_ENCRYPTION_KEY), budget, postTextLimit })
}

async function summariseThread(env: Env, ai: NonNullable<Env['AI']>, thread: DueThread, now: Date, budget: { remaining(): number; consume(): void }) {
  const { DB: db } = env
  const client = await threadClient(env, thread.workspaceId, thread.characterId, budget)
  if (!client) throw new Error('No connection')
  const chain = await readChain(client, { blog: thread.latestBlog, postId: thread.latestPostId, rootBlog: thread.rootBlog, rootPostId: thread.rootPostId,
    covered: thread.covered, maxFetches: Math.min(FETCHES_PER_THREAD, budget.remaining()) })

  let text: { card: string; body: string } | null = null
  let previous = chain.continues ? thread.body : '', count = chain.continues ? thread.postCount : 0
  const gaps = chain.gaps || (chain.continues && thread.gaps === 1) ? 1 : 0
  const chunks = chunkPosts(chain.posts)
  for (const [index, posts] of chunks.slice(0, CALLS_PER_THREAD).entries()) {
    text = await spend(db, now, stepPrompt(previous, posts, count), () => writeStep(ai, previous, posts, count))
    previous = text.body
    count += posts.length
    const done = index === chunks.length - 1
    // Saved after every call: a very long thread picks up here next run. An edit or a delete made meanwhile wins.
    const saved = await db.prepare(`UPDATE thread_summaries SET card=?, body=?, last_post_id=?, last_post_at=?, post_count=?, gaps=?, method=?, attempts=0, next_attempt_at=NULL, last_error=NULL, updated_at=?
      WHERE workspace_id=? AND reply_branch_id=? AND off=0 AND edited_at IS NULL`)
      .bind(text.card, text.body, done ? thread.latestPostId : [...posts].reverse().find(post => post.postId)?.postId ?? thread.covered, done ? thread.latestAt : null, count, gaps, SUMMARY_METHOD, new Date().toISOString(), thread.workspaceId, thread.id).run()
    if (!saved.meta.changes) return
  }
  // Only images or blank reblogs since last time: nothing to say, but don't look again.
  if (!text) await db.prepare('UPDATE thread_summaries SET last_post_id=?, attempts=0, next_attempt_at=NULL, last_error=NULL WHERE workspace_id=? AND reply_branch_id=?').bind(thread.latestPostId, thread.workspaceId, thread.id).run()
}

/** Reserve the most a call could cost before making it, then correct to the real figure. A failed call keeps its reservation. */
async function spend<T extends { neurons: number }>(db: D1Database, now: Date, prompt: string, call: () => Promise<T>): Promise<T> {
  const day = now.toISOString().slice(0, 10), estimate = estimateNeurons(prompt)
  const reserved = await db.prepare('INSERT INTO summary_usage (day,neurons) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET neurons=neurons+excluded.neurons WHERE neurons+excluded.neurons<=?').bind(day, estimate, DAILY_NEURONS).run()
  if (!reserved.meta.changes) throw new DailyCapError('Daily allowance used')
  const result = await call()
  await db.prepare('UPDATE summary_usage SET neurons=neurons+? WHERE day=?').bind(result.neurons - estimate, day).run()
  return result
}
