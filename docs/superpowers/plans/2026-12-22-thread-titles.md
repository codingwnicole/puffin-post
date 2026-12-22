# Automatic thread titles: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; the owner asked for it by name).

**Goal:** Title threads with their characters' names, without AI, and let the writer review, edit and lock titles.
**Architecture:** A pure title module shared by the Worker and the page, one recompute function in the Worker, one review page.
**Spec:** `docs/superpowers/specs/2026-12-22-thread-titles-design.md`

## Global constraints
- No new dependency, no AI call, no paid service. No live D1 writes, deploy or merge.
- Interface words: "character", never "muse" or "scene" (`vocabulary.test.ts`). New CSS in `redesign.css` with `rd-`.
- Migration number 0053 (0051 and 0052 belong to PR 43).

## Review focus
1. A phrase in a name line becomes a "character". Expect: no title change. (Task 1)
2. The add form posts its suggestion back and locks the title. Expect: automatic. (Task 3)
3. A partner's blog plays two characters. Expect: ask, don't pick. (Task 3)
4. Another account's titles or partners. Expect: untouched. (Task 3)
5. "Approve all" replaces a title someone wrote. Expect: those start unticked, and Undo works. (Task 4)

## Tasks
- [ ] 1. `src/tumblr/thread-parser.ts`: `parsePartnerMuses(texts, tags, own, hints=[])` with high and medium results. Test `tests/unit/thread-parser.test.ts`.
- [ ] 2. `src/shared/thread-title.ts`: `threadTitles(rows, joiner)`, `spokenTitle(title)`. Test `tests/unit/thread-title.test.ts`.
- [ ] 3. Migration 0053, `src/db/repositories/titles.ts` (`computeTitles`, `updateAutoTitles`, `knownPartnerNames`), and its callers. Test `tests/integration/thread-titles.test.ts`.
- [ ] 4. Card, Details, add form, review page, setting. Test `tests/e2e/thread-titles.spec.ts`.
- [ ] 5. Coverage test on real thread shapes through the simulated Tumblr; comparison with a local model.
