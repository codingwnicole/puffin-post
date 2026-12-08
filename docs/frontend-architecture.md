
# Frontend architecture (post-redesign)

The Writer's Desk redesign (phases 1–5, merged to `main` 2026-11-24) has shipped. The rules agents must follow live in [AGENTS.md](../AGENTS.md). This page describes the current shape of the frontend after the redesign, and what legacy work remains.

## Shape

| Layer | Where | Notes |
| --- | --- | --- |
| Entry | `src/web/main.tsx` | Mounts `<App/>` in StrictMode, loads `styles.css`, `landing-fixes.css`, then `redesign.css` (the redesign token sheet wins by load order); forwards uncaught errors to `/api/client-errors`; syncs saved theme on load and on OS theme change. |
| Routing | `src/web/App.tsx` | Hash router. `routeFor(hash)` returns the nav page and the element to render. Legal pages render outside the shell. Page swaps use the View Transitions API. |
| Shell | `components/AppShell.tsx` | Brand, primary nav, phone bottom tab bar + "More" sheet, command menu (Ctrl/⌘K), offline banner, toast host, session probe, desk rail. |
| Pages | `src/web/pages/*` | One per hash route. Each page owns its data and state; pages never import from other pages. |
| Components | `src/web/components/*` | Reusable UI (`rd-*` classes, redesign tokens). Must not import from pages. |
| Data | `lib/api.ts` | `api()` JSON wrapper, `apiUpload()` multipart wrapper, `staleGet()`/`peekCache()` stale-while-revalidate GET cache; every fetch ignores results after unmount. |
| App state | `lib/toast.ts` | Undo toast store (`useSyncExternalStore`) and the GET cache are the only app-wide state; everything else stays local to the page that owns it. |
| Motion | `redesign.css` motion tokens and reduced-motion block + `lib/motion.ts` | CSS transitions/keyframes on `--motion-*`/`--ease-*` tokens, zeroed under `prefers-reduced-motion`. `useEntered()` for one-shot entrances, `runSceneMove` for scene-card glides, View Transitions for page swaps. |
| Theme | `lib/theme.ts`, `components/ThemeMenu.tsx` | `data-theme` on `<html>`, light/dark/system, saved in localStorage. |
| Canvas export | `components/TradingCard.tsx`, `lib/stats-card.ts` | PNG/GIF export of trading cards and stats images. Canvas export code and trading-card themes are the only places that hold colours as data. |

No router, state, styling, or animation library is installed. Dependencies the browser bundle uses: `react`, `react-dom`, `gifenc` (animated card export), `zod` (shared validation), and three self-hosted font packages (`@fontsource/young-serif`, `@fontsource-variable/figtree`, `@fontsource-variable/newsreader`, all OFL; the CSP only allows fonts from `self`).

## Audit findings

### Corrected (historical, pre-redesign pass)

| Area | Problem | Fix |
| --- | --- | --- |
| Data | Inbox "Load more" sent `offset` twice after the first page (`?offset=100&offset=200`). The server reads the first value, so the second click repeated page 2. Any edit after paging reloaded only that later page. | `offset` is now passed only by `loadMore`. `reload()` returns to page 1. |
| Data | Inbox filters were written to the URL as `includeArchived=true` but read back only as `archived=1`, so "Show archived" was lost on reload, Back, or a shared link. | Both spellings are now read. |
| Data | Moodboard uploads on the profile page ignored failed responses, so a rejected image looked like it had uploaded. | Uploads go through `apiUpload()`, which throws the server's error. |
| Data | Editing a card's portrait from the profile page uploaded it to the character's **icon** instead of the portrait, despite the "separate from your icon" hint. The Characters page did it correctly. | The profile page now posts to `/portrait`, like the Characters page. |
| Data | Seven hand-written multipart `fetch` calls each had their own error handling. Some dropped the server message, and none showed the signed-out message. | One `apiUpload()` in `lib/api.ts`. |
| Routing | The archived-character page linked each thread with the branch id where the starter id belongs, so every link opened "not found". | Links use `starterId`. |
| Routing | A nested ternary chain plus a separate list of page names in `pageForRoute` meant a new route had to be added in three places, and the unreachable fallback was still "coming soon" copy. | A single `routeFor()` table. The dead fallback is removed. |
| Structure | `SharePanel` (a component) imported `statsCardBlob` from `CharactersPage`, a circular page↔component import. | Moved to `lib/stats-card.ts`. |
| DOM | Entrance-animation "done" flags were set with `document.querySelector(...).setAttribute` on a timer, including one aimed at a `.character-grid` that no longer exists. | `useEntered()` sets the attribute through React. The dead target is removed. |
| DOM | The phone More sheet found itself and its fields with `document.querySelector`. | Uses a ref. |
| CSS | Two `@keyframes toast-in` definitions; the first was dead. | Dead copy removed. |
| Copy | User-facing text still said "Puffin" in six places, plus downloaded file names. | Now "RP Thread Buddy" / "Thread Buddy". Storage keys and the service worker path are unchanged. |
| Profile | Card download errors in the profile overlay were swallowed. | Shown in the page's alert. |
| Inbox | On an empty inbox, the "+ Add a thread" link and the onboarding pointed at a form that wasn't rendered, so a new user couldn't add a thread from the Inbox. | The form renders on an empty inbox too. |
| Inbox | Filtering down to zero results hid the filter bar (showing onboarding instead), so there was no way to clear the filter. | Filters stay visible, with a "No scenes match these filters" message. |
| Dialogs | Escape in the card editor discarded unsaved edits without asking. | Escape and Cancel ask first when the card changed. |
| Dialogs | No modal kept focus inside or returned it on close. The character delete dialog had no keyboard exit. | Native `<dialog>.showModal()` on all five modals; `cancel` handles Escape and preserves the unsaved-card prompt. |
| Shell | The phone More sheet's "Quick note" field was never saved. | Enter saves it to the Parking Lot as a note. |
| Inbox | Branch autosave wrote both records and reloaded the whole inbox on every blur, even with no change. | Skips the write when nothing changed. |
| Shell | Nested `<p>` in the sidebar footer (invalid HTML, React warning). | Inner element is a `<span>` with the same spacing. |
| Cards | Animated GIF card exports built their 255-color palette from the portrait's first frame only, so later frames came out in the wrong colors (a blue frame rendered brown). | The single palette is sampled from every frame. |
| Tests | The e2e sign-in fixture failed on Windows (inline SQL through cmd.exe) and in current Chromium (a Secure cookie set against an `http://` URL is rejected). About 20 specs also targeted removed or renamed UI (the "More filters" panel, `<details>` More menu, old card labels, the three-panel card download, the old cookie-banner wording). | Fixture seeds from a SQL file with retries and sets the cookie via `https://localhost`. Stale specs updated to the current, intended UI. New `pre-redesign-fixes.spec.ts` covers the fixes above. |

### Known debt, left on purpose

- **Legacy CSS still loaded.** `styles.css` (56 KB) and `landing-fixes.css` (25 KB) are still imported in `main.tsx`, mostly for pages that haven't yet got their own redesign layout rules. `redesign.css` (102 KB) holds the tokens and new `rd-*` styles and wins by load order. Give each remaining page its own redesign rules, delete the legacy rules it no longer needs, and delete both files and their imports once they're empty (`docs/redesign/tools/css_prune.py` helps). Chromium CSS coverage over the e2e suite is not a safe guide, because the suite never reaches some states (Tumblr connection assignment, support statuses, sprint rooms opened in a second context).
- **Dense one-line JSX.** Several pages (`InboxPage`, `ConnectionsPage`, `SettingsPage`, `AppShell`) are written as very long lines. Reformat them only when the redesign rebuilds that page's markup, to keep diffs reviewable.
- **Repeated dialog markup.** The five dialogs use native focus trapping, Escape handling, and focus restoration. Extract a shared Dialog component only if it removes more code than it adds.
- **Duplicated local types.** `Character`, `ArchivedCharacter` and `blogLabel` are redeclared in several pages.
- **`settings` uses `any`** for its API data.
- **Visual checks.** The two checks that used to fail on purpose — `layout.spec.ts` "first branch card on screen at 390px" and `visual-system.spec.ts` "dark depth" — now pass. Do not loosen their assertions.
- **Backend tests (fixed 2026-11-21).** Three were stale after the security pass (the magic-link allowlist entry, test push endpoints outside the push-host allowlist, and a blog-assignment setup that broke a unique index). Two were a real bug: `toPost` in `src/tumblr/client.ts` threw on a non-numeric timestamp and discarded the post, losing its reply excerpt. Now handled by `tumblrTime()`.

## Implementing the redesign

The redesign is shipped, so the "implementing the redesign" section is historical. Any future visual work should:

- Keep to `redesign.css` and `rd-*` class prefixes; never add to `styles.css` or `landing-fixes.css`.
- Reuse existing tokens, type styles, and components. Ask the owner before adding a color, font, or token that `DESIGN.md` doesn't have.
- Delete replaced legacy rules in the same change.

## Decisions that should wait for the new design

- **Route-level code splitting** (`optimize` in HANDOFF.md) — lazy-load pages so the initial bundle stays small.
- **Phone Dashboard toolbar and compact character cards** (`adapt` in HANDOFF.md).
- **Command menu search across threads and characters** (`harden` in HANDOFF.md).
- **Whether the desk rail shows on every page** — owner decision.
- **Writing goals** — needs API and schema work; owner approval first.
- **Landing copy and proof** — states product claims; needs the owner.

## Decisions that should wait for the new design

- Styling approach: plain CSS with tokens (current) vs CSS modules vs a utility framework. Pick it with the design system, not before.
- Whether any interaction needs a JS animation library. Today CSS, the View Transitions API, and the card's pointer-driven custom properties cover everything.
- Navigation structure: sidebar + phone bottom bar + More sheet, and whether the command menu stays.
- Trading-card themes, card layout, and export dimensions (these are content as much as style).
- Icon set: `Icon.tsx` is the only icon registry (`<Icon name>`, always `aria-hidden`, sized by `--icon-size`, coloured by `currentColor`). Where a clear match exists it uses Chikin Variety Glyph Icons by chikin icons, plus more/search/star from Jumpicon Glyph Icons by Ayub Irawan and chat/palette/cards from Communication Glyphs and Gui Glyphs Icons by wishforge.games (all SVG Repo, CC BY 4.0, viewBox cropped). The turn badges use Chikin's pencil and alarm. The credit lives in the nav footer and must stay while those glyphs ship. `bot` had no match in any collection reviewed (Chikin, Jumpicon, Communication, User Interface, Interface Elements, Gui, Computers and Hardware, Applications and Programming, Arrow, Geoglyphs) and is still a hand-drawn stroke. The redesign can swap any entry in one place.
- Whether the phone More sheet stays a swipe sheet.
- Next.js: not justified. The app is a client-rendered, signed-in SPA behind one Worker. Public share pages are already server-rendered by the Worker (`src/routes/public-share.ts`). A migration would add hosting complexity for no user-visible gain.

