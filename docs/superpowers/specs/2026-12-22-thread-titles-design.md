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
| Name line in the post: `who: Felix & June`, `ft. June`, `muse: June`, `Felix × June` alone on a line | high | yes |
| Tag pairing the thread's character with a name: `felix & june`, `convo: felix & june` | high | yes |
| Partner blog the writer has confirmed as one character before (new threads only) | high | yes |
| Partner blog is one of the writer's own blogs, with one character | high | yes |
| `for: June`, `with: June`, `ft. june` as a tag, a pair in lower case joined by "and" | medium | no, offered as a one-tap suggestion |
| Partner's typed name, or `@blog` | low | yes, as an honest stand-in, with "Name their character" next to it |
| Nothing known | none | `Felix × ?`, same prompt |

A medium name becomes high when a tag or the partner's blog address also has it. Two different answers in the tags count as no answer.

**Never invent a name.** The parser reads only name lines and tags, never story text. A pair with no label must contain the writer's character, and phrases (`with: a broken heart`) are rejected.

## Remembering a partner's character

There is no mapping table. The confirmed names already sit on the partner's threads, so "what does blog X play" is a query over them. One confirmed name fills in new threads with that partner. Two or more (a blog with several characters) fill in nothing and appear as buttons to pick from. Correcting a confirmed name also corrects the threads that were filled in from it. It is scoped to the workspace, like partners are.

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
