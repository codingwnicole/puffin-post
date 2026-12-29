# RP Thread Buddy private-beta runbook

This runbook gets a private Worker beta online without putting credentials, Tumblr tokens, or personal test URLs in Git. Companion documents: `recovery.md` (database and deploy recovery).

## Recovery

For database backups, restores, deletion re-application, partial imports, interrupted deploys, and checking the live revision: read `recovery.md` first. D1 Time Travel restores the target database in place; it cannot be used to test a production restore on a scratch database. Use synthetic data in a separate non-production database to test export/import procedures. Create and securely retain a dated export before schema migrations.

## Before touching production

- [ ] Run `npm.cmd test`, `npm.cmd run test:e2e`, and `npm.cmd run build` locally.
- [ ] Verify `git status --short` contains no `.dev.vars`, `.env`, token exports, or generated database files. `debug.log` is a local diagnostic file; do not commit it.
- [ ] Use `https://rpthreadbuddy.app` as `APP_ORIGIN`; keep `puffinpost.app` attached to the same Worker for its 301 forwarding response. Keep `rpthreadbuddy.com`'s existing 301 redirect to `.app` and preserve paths and query strings.
- [ ] Create a separate Cloudflare D1 database for production and a private R2 bucket for icons. Do not reuse local resources.
- [ ] Register the Tumblr OAuth 1.0a callback URL `https://rpthreadbuddy.app/api/tumblr/callback` in the Tumblr app settings.
- [ ] Verify Resend has a sending domain and exact `MAIL_FROM` address for magic links. The address must be verified before deployment; `noreply@example.com` and any local example are not valid production senders.

## Provision Cloudflare resources

Run these commands after authenticating your own Wrangler session. They create state, so do them intentionally and record resource IDs in a password manager or private deployment notes, never this repository.

```powershell
npx wrangler d1 create threadums-production
npx wrangler r2 bucket create threadums-icons-production
```

Copy `wrangler.jsonc` to a private deployment-only configuration (or replace the checked-in local placeholder only in an uncommitted working copy) and set:

- the production D1 `database_id` and `database_name`;
- the production R2 `bucket_name`;
- the `SPRINT_ROOMS` Durable Object binding and the `v1` SQLite class migration from the checked-in config. This migration is applied by Wrangler when the Worker is deployed to that environment;
- `APP_ORIGIN` to `https://rpthreadbuddy.app`;
- `MAIL_FROM` to the Resend-verified sender `RP Thread Buddy <hello@mail.rpthreadbuddy.app>`;
- the Worker/custom-domain name chosen for the beta.

`MAIL_FROM` is an ordinary non-secret Worker variable. In the private production configuration, it belongs beside `APP_ORIGIN`, never in a secret command:

```jsonc
"vars": {
  "APP_ORIGIN": "https://rpthreadbuddy.app",
  "MAIL_FROM": "RP Thread Buddy <hello@mail.rpthreadbuddy.app>"
}
```

Every email also carries `Reply-To: support@rpthreadbuddy.app` (set in `src/mail.ts`), except support and feedback reports, whose Reply-To is the person who sent them. That inbox must be able to receive mail.

### Operator (admin) access

There is one admin: the user whose ID is in the `MODERATOR_USER_ID` Worker secret. It lets that account reply on Help & feedback, change a report's status, delete reports, manage the roadmap, and disable reported character shares. Nothing else. The API checks it on every request (`src/auth/moderator.ts`); the page only shows the controls when `/api/support` says `canManage: true`. No database column, sign-up field, or profile setting can grant it, and workspace owners are not admins. When the secret is unset, every admin action returns 403.

Grant or change the admin:

1. Look up the user ID with a read-only query (match by email for the lookup only; never configure the role by email). It must return exactly one row:

   ```powershell
   npx wrangler d1 execute threadums-production --remote --config .\wrangler.production.jsonc --command "SELECT id FROM users WHERE email = '<operator-email>'"
   ```

2. Set the secret and paste the ID at the prompt (it takes effect at once, no redeploy, and survives later deploys). Running it again with the same ID changes nothing:

   ```powershell
   npx wrangler secret put MODERATOR_USER_ID --config .\wrangler.production.jsonc
   ```

3. Check it: `npx wrangler secret list --config .\wrangler.production.jsonc` lists the name. Signed in as the admin, Help & feedback shows Status, Reply and Delete on each report.

Remove the admin (roll back): `npx wrangler secret delete MODERATOR_USER_ID --config .\wrangler.production.jsonc`. Admin actions then fail closed. Do not also put `MODERATOR_USER_ID` in `vars`: Wrangler refuses a var and a secret with the same name.

Taking down a character share: a mini site has no link of its own. All its pages and pictures live under the character's `/c/<slug>` link, so disabling a reported share takes down every page of the site at once. The same happens when the writer turns sharing off, which also deletes the published copy: sharing again brings back only the card until they publish the site again. Their private draft is kept. Copies already open or cached can last about a minute (five for pictures).

Audit: each admin status change, reply and delete writes a `moderator_action` line (user ID, action, target ID, time) to Workers Logs. Secret changes appear in the Cloudflare account audit log.

Keep `remote: false` and the all-zero database ID in the committed config. This makes an accidental `wrangler deploy` from a fresh checkout fail instead of silently targeting a real database.

Apply every migration once, in order:

```powershell
npx wrangler d1 migrations apply threadums-production --remote --config .\wrangler.production.jsonc
```

This applies D1 schema changes, including `0041_writing_sprints.sql`. The room Durable Object class is a separate Worker migration: keep the `v1` entry in the private production config and confirm it appears in the deployment output. Do not remove that class migration from later configs.

The scheduled refresh trigger is already configured for every 30 minutes. Confirm it appears in the Worker trigger list after deployment; do not add a second cron trigger by hand.

## Set secrets

Set secrets interactively—never with shell history containing their values and never in `wrangler.jsonc` or `.dev.vars.example`.

```powershell
npx wrangler secret put SESSION_SECRET --config .\wrangler.production.jsonc
npx wrangler secret put TOKEN_ENCRYPTION_KEY --config .\wrangler.production.jsonc
npx wrangler secret put TUMBLR_CONSUMER_KEY --config .\wrangler.production.jsonc
npx wrangler secret put TUMBLR_CONSUMER_SECRET --config .\wrangler.production.jsonc
npx wrangler secret put RESEND_API_KEY --config .\wrangler.production.jsonc
npx wrangler secret put BOOTSTRAP_OWNER_EMAIL --config .\wrangler.production.jsonc
```

`SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` must be cryptographically random and retained safely. Rotating the latter makes previously stored Tumblr credentials unreadable unless a key-version migration is planned first.

Public magic-link sign-up is open during this beta. Anyone who can receive the email link can create a private workspace; invitations add shared-workspace memberships. `BOOTSTRAP_OWNER_EMAIL` is only the fallback recipient for support reports, not an account allowlist.

Deploy only after all bindings and secrets are present:

```powershell
$env:WRANGLER_CONFIG='wrangler.production.jsonc'; npm.cmd run build; Remove-Item Env:WRANGLER_CONFIG
npx wrangler deploy
```

The Vite Cloudflare plugin bundles the Worker and client, then writes `dist/puffinpost/wrangler.json` (with `assets.directory` filled in) and points plain `wrangler deploy` at it. Don't pass `--config` to `wrangler deploy`: that skips the build output and fails with "The `assets` property ... is missing the required `directory` property". On macOS/Linux: `WRANGLER_CONFIG=wrangler.production.jsonc npm run build && npx wrangler deploy`.

## Private beta onboarding

1. Use the first owner magic link to create the initial private workspace.
2. In Settings, issue one invite at a time and send it directly to the intended beta person. Revoke an invite if it is copied, sent to the wrong person, or unused after the test period.
3. Each beta participant connects only their own Tumblr test account, then selects one returned blog for each character.
4. Use the [Tumblr test script](tumblr-test-script.md). Log product defects without including magic links, cookies, post text, Tumblr OAuth tokens, or Discord links containing private identifiers.

## Beta acceptance checklist

- [ ] Invite acceptance works once and only for its intended beta user.
- [ ] Request a magic link from the production beta origin, receive it from the verified `MAIL_FROM` sender, and complete sign-in successfully.
- [ ] Tumblr connect and reconnect both work; returned blogs can be attached to characters.
- [ ] One starter supports three independent reply branches.
- [ ] A new partner reblog/reply changes only its matching branch.
- [ ] Manual status override remains in place after refresh.
- [ ] Character icon upload/fallback initials work and a different workspace cannot load the icon.
- [ ] At 390px wide, navigation and combined filters remain usable.
- [ ] Solo sprint replies stay separate across a reload; account history contains totals only, and deleting a local sprint removes its browser copy.
- [ ] A private sprint room accepts its invitation/password, enforces its participant limit, keeps reply text private, and expires within 24 hours.
- [ ] Light, dark, and each preset palette remain legible.
- [ ] A deliberately failed refresh preserves old data and displays its branch-specific warning.
- [ ] Archive/restore affects only one reply branch.
- [ ] CSV download opens with literal cell values; entries beginning with formula characters do not execute.

## Backup, monitoring, and rollback

- Export a D1 backup before schema changes and keep a dated encrypted copy outside the repository.
- Keep the previous Worker deployment available. If a release is bad, use the Cloudflare dashboard or `wrangler rollback` to return to the preceding deployment; do not roll back D1 migrations blindly.
- If a deployment causes data corruption risk, first disable the cron trigger, then roll back Worker code, then investigate from a backup copy.
- Watch Worker error rate, D1 errors, and scheduled-event failures during the beta. A transient Tumblr error should be visible on the branch without deleting its last known state.
- If Tumblr credentials are exposed, rotate the consumer secret, revoke affected connections, and tell affected beta users to reconnect. Do not attempt to edit encrypted token blobs manually.
