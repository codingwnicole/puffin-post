# Automatic thread titles from character names

Asked for by the owner on 2026-12-22. Status: built on `claude/project-thread-1c7qvi`, not merged or deployed. The AI fallback is designed only.

## What it does

A thread is titled with the characters in it: `Felix × June`, `Felix × June × Theo`. The writer's character comes first, then partner characters in the order their partners were added. A new post never changes a title; only a change of names, labels or the joiner setting does.

(Examples here use made-up names. The product never shows sample names: a new account has no titles.)

## Where a name comes from, in order

| Source | Confidence | Goes in the title |
|---|---|---|
| The thread's own character (always set: a thread can't be saved without one) | high | yes |
| Partner character typed or confirmed by the writer on this thread | high | yes, and never overwritten |
| Name line with a label and the thread's own character: `who: Felix & June`, `cast: Felix, June` | high | yes |
| `muse: June`, `who: June`: one capitalised name after a label | high | yes |
| `Felix × June` or `felix x june` as a line of its own, or as a tag | high | yes |
| Tag with a pairing label: `convo: felix & june`, `pairing: felix & june` | high | yes |
| Partner blog the writer has confirmed as one character before (new threads only) | high | yes |
| Partner blog is one of the writer's own blogs, with one character | high | yes |
| `Felix & June` with no label, `felix / june`, `for: June`, `with: June`, `ft. June` | medium | no, offered as a one-tap suggestion |
| Partner's typed name, or `@blog` | low | yes, as an honest stand-in, with "Name their character" next to it |
| Nothing known | none | `Felix × ?`, same prompt |

A medium name becomes high when the partner's blog address has it (`juneblog`), or when a line and a tag both pair it with the thread's own character. Tags that disagree count as no answer. A label followed by more than names (`who: Felix, 24, detective`, `who: Felix & June, rooftop bar`) is medium.

**Never invent a name.** `Felix & June` and `Felix & Coffee` have the same shape, and so do `felix / june` and `felix / musings`, so those shapes only ever offer a name. The reader looks at name lines and tags, never at story text, and drops phrases (`with: a broken heart`). What it can't rule out: a labelled line that pairs the character with a capitalised noun (`who: Felix & Wanderlust`).

With more writers in a thread than names in the post, a name goes to the writer whose blog matches it. Otherwise it is offered, and never to a second writer once one has it.

## Remembering a partner's character

There is no mapping table. The confirmed names already sit on the partner's threads, so "what does blog X play" is a query over them. One confirmed name fills in new threads with that partner. Two or more (a blog with several characters) fill in nothing and appear as buttons to pick from. Correcting a confirmed name also corrects the threads that were filled in from it. Moving a thread to another partner clears the old partner's character. It is scoped to the workspace, like partners are.

## Same characters, more than one thread

Every thread in the clash gets a short tail, first match wins:

1. a label the writer typed (always shown, clash or not): `Felix × June — rooftop`
2. a scene-style tag the others don't share (`thread:`, `scene:`, `plot:`, `event:`, `verse:`, `v:`, `au:`)
3. the date it started: `Felix × June — 3 Dec` (year added when the years differ)
4. same day too: `Felix × June — 3 Dec, no. 2`

`Felix × June (2)` was rejected as the main answer: it says nothing about which thread it is, and the number depends on what else exists. Archived threads count, so archiving never changes a title.

## Automatic, locked, and not reviewed yet

- `title_auto = 1`: kept up to date.
- `title_auto = 0`, `title_names_seen` set: the writer's own title. Never changed. If the names differ from `title_names_seen`, Details offers the new names.
- `title_auto = 0`, `title_names_seen` null: from before this feature. Never changed until the writer approves it on the review page.

`updateAutoTitles(db, workspaceId)` recomputes the workspace and writes only what differs. It runs after anything that can change a name.

## AI

Not shipped. The owner chose no AI on threads the same day, and the privacy page says no thread goes to an AI service. If it ever comes back it must be an opt-in with a clear label. Design: only for threads still showing `@blog` or `?`; input is the first 5 lines and tags of the root post, never the body; output is names plus the exact words each came from; the server drops any name that isn't literally in those words, then shows the rest as suggestions, never as titles; cached per set of participants.

## Approaches considered

1. **Compute titles when they are shown.** No stored state, but eight places read `starters.title`, and SQL search needs it. Rejected.
2. **Stored title, recomputed on change (picked).** Readers stay as they are.
3. **A mapping table for blogs.** A second copy of what the threads already say. Rejected.

## Tumblr's three-day rule

Names are stored. The line they came from is not: the evidence column says which post and what kind of line.

## Coverage, measured 2026-12-22

`tests/integration/thread-title-coverage.test.ts` runs 31 hand-written thread shapes through the real import code and a simulated Tumblr. 13 (42%) get the right title with no help, 18 (58%) need one confirmation, and none gets a wrong or invented name. Eight of the 18 are traps where no title could be right. Seven of the 18 offer a name as a button: the right one in five, and a topic ("Wanderlust", "Heavy Angst") in two of the traps. The shapes were written by hand, so this shows what the reader can do, not how often real posts look like each one.

Before the final code review the reader scored 15 of 26, because it trusted `Felix & June` and `ft. June` on their own. It also trusted `felix / musings`. Asking was chosen over guessing.

## AI options compared (nothing here is shipped or paid for)

| | Right | Wrong | Cost | Post text leaves the server | Notes |
|---|---|---|---|---|---|
| Rules, this branch (20 single-post shapes) | 7 | 0 | none | no | the rest ask |
| Local open model: spaCy `en_core_web_sm` 3.8 (MIT, 15 MB) | 5 | 2 | none, about 5 ms a post | no | measured with "Clara", since it reads "June" as a month (0 right). Doesn't run in a Worker |
| Hosted: Cloudflare Workers AI, e.g. `gemma-4-26b` | not run | not run | about $0.00005 a title by list price, and roughly 2,100 a day inside the free allowance | yes: first lines and tags would go to Cloudflare | needs an opt-in, a label and new privacy wording |

If AI is ever wanted: start with an opt-in "Suggest a name" button on threads still showing `@blog`, built as described under AI above.
