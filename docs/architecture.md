# RP Thread Buddy architecture

One Cloudflare Worker (Hono) serves the API and the built React single-page app. D1 holds all data, R2 holds character icons, a cron trigger runs background sync.

## Modules

| Path | Responsibility |
| --- | --- |
| `src/worker.ts` | Wires routes under `/api`, security headers, same-origin check for writes, error handler, cron entry (`scheduled`). |
| `src/auth/sessions.ts` | Signed `__Host-` session cookie, expiry, revocation, membership checks. |
| `src/auth/magic-links.ts`, `passwords.ts` | Single-use email sign-in links, password hashing and sign-in. Passwords can be added after email-link sign-in. |
| `src/auth/moderator.ts` | Moderator check against the configured server-side user ID. |
| `src/auth/invites.ts` | Shared-workspace invites and owner checks. |
| `src/auth/rate-limits.ts` | Atomic D1-backed rate limits for sign-in, email requests and expensive calls. |
| `src/routes/starters.ts` | Add/resolve threads (reads the Tumblr post), titles, premise. |
| `src/routes/branches.ts` | Inbox, per-partner reply branches, status, archive/restore. |
| `src/routes/reply-drafts.ts` | Parking lot drafts and converting them to threads. |
| `src/routes/sprints.ts`, `src/shared/writing-sprints.ts` | Account-scoped aggregate sprint history and shared word-credit rules; reply prose is not accepted by the history API. |
| `src/routes/sprint-rooms.ts`, `src/sprints/room.ts` | Private room setup/join and a Durable Object per room for the authoritative timer, participant list, round totals, WebSockets, and 24-hour expiry. |
| `src/routes/characters.ts`, `character-planner.ts` | Cast, archive/restore, icons, planner. |
| `src/routes/connections.ts`, `tumblr.ts` | Tumblr OAuth connect, blog list, blog-to-character assignment, disconnect. |
| `src/routes/tumblr-activity.ts` | Mentions and recent posts feed per blog. |
| `src/routes/groups.ts`, `partners.ts`, `tags.ts`, `title-styles.ts` | RP groups, partners, tags, title formats. |
| `src/routes/export.ts` + `src/export/csv.ts` | CSV export of the active workspace. |
| `src/routes/settings.ts` | Account settings and account deletion. |
| `src/routes/push.ts` | Web push subscriptions and due reminders (`sendDuePushes`). |
| `src/routes/support.ts`, `feature-suggestions.ts` | Support board and suggestions; email to the team via Resend. |
| `src/routes/client-errors.ts` | Redacted browser error reports. |
| `src/tumblr/client.ts` | The only code that calls api.tumblr.com (OAuth signing, timeouts, host allowlist, 429). |
| `src/tumblr/refresh.ts` | Whose turn it is, from a thread's reblog notes. |
| `src/tumblr/normalize.ts` | Post link parsing, blog identifiers, tag normalising. |
| `src/refresh/runner.ts` | Cron sync: picks blogs fairly, refreshes threads within budgets, backoff, push summary. |
| `src/storage/icons.ts` | R2 icon upload/download with workspace checks. |
| `src/db/migrations` | Schema, applied in order by wrangler (additive changes only once live). |
| `src/db/repositories` | Shared SQL for starters, branches, drafts, workspaces. |
| `src/shared/redact.ts` | Strips tokens, emails and writing from log lines. |
| `src/web/pages/*` | One page per hash route (Inbox, Parking lot, Characters, Planner, Connections, Activity, Writing Sprints, Settings, Support, Legal, thread page). |
| `src/web/lib/sprint-drafts.ts` | Browser-only sprint draft persistence (IndexedDB with localStorage fallback) and cross-tab draft locks. |
| `src/web/lib/api.ts` | Fetch wrapper, per-user GET cache (cleared on sign-out and workspace switch). |

## Secrets

Worker secrets (never in git; local copies in `.dev.vars`): `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY` (encrypts Tumblr tokens at rest), `TUMBLR_CONSUMER_KEY`/`SECRET`, `RESEND_API_KEY`, `PUSH_VAPID_PRIVATE_KEY`. Plain vars in Wrangler config: `APP_ORIGIN`, `MAIL_FROM`, `REFRESH_FETCH_BUDGET`, and `MODERATOR_USER_ID`. The moderator variable must contain an existing user ID; an unset value disables moderator actions. Tumblr tokens never leave the Worker.

## Workspace scoping

Every protected tenant-data route calls `requireWorkspace(c)`, which checks the session and current membership and returns `{ db, workspaceId }`. Public share pages, email-link confirmation, and the push public key are intentional public routes. Tenant-table statements filter by `workspace_id`; `tests/integration/tenant-scoping.test.ts` checks this (with an allowlist for cron and account deletion). Cross-user tests: `ownership.test.ts`, `cross-user.test.ts`, `tests/e2e/real-flows.spec.ts`.

New accounts are created through the email-link flow. Password sign-in is available for users who set a password after signing in by email. Public email-link sign-up is currently open; each verified address receives a private workspace.

## Cron sync

Every 30 minutes `runRefreshBatch` takes up to 60 blogs: rank 1 of every workspace first (stalest first), then rank 2, so a big account cannot starve a small one. Blogs in backoff (`refresh_cursors.next_retry_at`) are skipped. Per blog: one notifications call, one notes call per thread (shared across the character's blogs), one post read per new reply. Budgets: Tumblr fetches (default 30, `REFRESH_FETCH_BUDGET`) and D1 calls (800). A Tumblr 429 stops the run and holds the next one until Retry-After. Ceiling: Tumblr allows 1,000 calls/hour and 5,000/day for the whole app.

## Handling a crowd

- **Copies of the server:** Cloudflare starts as many Workers as the traffic needs, close to each visitor, so there is no load balancer to run. Keep it that way: no state in module variables; use D1, R2 or a Durable Object.
- **Caching:** public character pages (`/c/*`) are kept for a minute per Cloudflare location (`public-share.ts`). The share row is read on every visit, so a link that was turned off or rotated stops at once. Built files under `/assets/` are kept by browsers for a year (`worker.ts`). Signed-in `/api` answers stay `no-store`.
- **Background work:** Tumblr sync, pushes and clean-up run in the cron. Team emails go out in `waitUntil` after the reply. Sign-in and invite emails are awaited on purpose, so a failure can be shown.
- **Load test:** `npm run load-test` (or `npm run load-test 50 500`) fills a throwaway local database with 1,000 writers and opens the main pages 10, 100 and 1,000 at a time. Compare runs before and after a change.
- **First real limits:** Tumblr's 1,000 calls an hour for the whole site, then due pushes (9 a run, `sendDuePushes`).

## Latest-reply previews

Tumblr's API agreement limits keeping post text to three days without reading it again (`src/tumblr/previews.ts`). The cron clears any stored preview (`latest_reply_excerpt`) not read for 71 hours (`latest_reply_read_at`). Pages that show previews (Dashboard, thread page, Tumblr activity) ask `POST /api/branches/previews` for rows marked `previewDue`: missing, or two days old. So the cost follows the threads people look at, not all threads. Limits: 20 posts a request, 200 an hour per account, 400 an hour and 2,000 a day for the site, on top of the cron's 1,440 a day. That keeps about 4,000 viewed threads fresh; past it, cards show the premise instead.

## Thread recap (no AI)

Opening a thread's details calls `GET /api/branches/:id/recap`: it reads the reblog chain (`src/summaries/chain.ts`) live and returns the opening, the last lines from up to four writers and a post count (`recap.ts`). Nothing is stored, on the server or in the browser, because Tumblr's API agreement limits keeping post content to three days. At most 60 an hour per workspace, and none while Tumblr has asked us to slow down. The writer's own "Story so far" note is `reply_branches.user_recap` and shows on the card.

## Thread summaries ("Story so far"), AI, switched off

Decided 2026-12-22: everyone gets the recap above, and this stays hidden (no `AI` binding in production). The privacy page says no thread goes to an AI service, so **adding the binding makes that page false**: change it first. Draft wording is in the design doc.


After the refresh, the cron runs `runSummaries` (`src/summaries/runner.ts`) for accounts that turned it on: read the reblog chain (`chain.ts`), ask an open model on Workers AI for an update (`write.ts`), save it in `thread_summaries`. Post text is never stored. Work is found by query, not a queue. A row with `edited_at` belongs to the writer and is never written automatically. Limits: 5 threads and 10 Tumblr requests a run, 9,000 neurons a day across the site (`summary_usage`). Without an `AI` binding the feature is hidden. Design and open questions: [thread summaries design](superpowers/specs/2026-12-22-thread-summaries-design.md).

## Writing sprints

See [writing-sprints.md](writing-sprints.md) for the privacy boundary, word attribution behavior, room protocol, retention, and deployment checklist. Sprint prose remains in browser storage; D1 history stores totals only. Private room state is isolated in a per-room Durable Object and expires within 24 hours.

## Duplicated rules

Consolidated: none this pass (no duplicate was small enough and tested on both sides).
Left as is, for later:
- Turn status labels ("Your turn"/"Their turn") are written out in several components; T9d moves them to one component.
- Blog identifier normalising exists in `normalize.ts` and a private copy in `client.ts` (`blogNameToIdentifier`).
- Thread titles are made from character names, without AI. `src/shared/thread-title.ts` builds them, `src/tumblr/thread-parser.ts` finds the names, and `src/db/repositories/titles.ts` keeps stored titles current. Call `updateAutoTitles` after any new write that can change a character, partner, partner character, blog assignment, thread tag or label. Only `title_auto = 1` titles are ever rewritten. Rules and coverage: [thread titles design](superpowers/specs/2026-12-22-thread-titles-design.md).
