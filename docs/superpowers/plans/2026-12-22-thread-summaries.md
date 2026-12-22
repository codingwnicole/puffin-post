# Automatic thread summaries: plan

Spec: [design](../specs/2026-12-22-thread-summaries-design.md). Written alongside the build, since the request was to design and implement in one go. Each task had its failing test first.

- [x] Chain reading, `src/summaries/chain.ts`, `tests/unit/summary-chain.test.ts`
- [x] Prompt, checks on the reply, cost estimate, `src/summaries/write.ts`, `tests/unit/summary-write.test.ts`
- [x] Migration 0050, background job, edit lock, daily cap, `src/summaries/runner.ts`, `tests/integration/summaries.test.ts`
- [x] Routes for edit, remove, write now, and the account and RP switches
- [x] Export and account deletion
- [x] Card line, details block, Settings block, `tests/e2e/story-so-far.spec.ts`
- [ ] Owner: approve the push and the merge
- [ ] Owner: apply migration 0050 to the live database before the deploy
- [ ] Owner: add `"ai": { "binding": "AI" }` to `wrangler.production.jsonc`; without it the feature stays hidden and nothing is sent
- [ ] Turn it on for one account, compare five real threads with their posts, and read `summary_usage` after a day
