---
name: RP Thread Buddy
description: A thread tracker and writing desk for roleplay writers, built as warm paper under a desk lamp.
colors:
  paper: "#EAE2D5"
  sheet: "#FBF8F2"
  sheet-inset: "#F5EFE6"
  sheet-quiet: "#EDE5D9"
  ink: "#2D2925"
  ink-soft: "#5C544B"
  ink-faint: "#6B6156"
  hairline: "#E3DACC"
  hairline-strong: "#8A7E70"
  meadow: "#56715B"
  meadow-tint: "#DDE6D8"
  harbor-ink: "#2F5F63"
  your-turn: "#86506A"
  your-turn-tint: "#F1E1E7"
  their-turn: "#4D6488"
  their-turn-tint: "#E0E7F1"
  new-scene: "#4F6E52"
  new-scene-tint: "#DFE9DB"
  queued: "#7A644F"
  queued-tint: "#ECE3D8"
  danger: "#9A3B32"
  danger-tint: "#F6E0DC"
  night-paper: "#1C1A17"
  night-sheet: "#262320"
  night-ink: "#EFE8DC"
  night-meadow: "#A3C0A4"
typography:
  display:
    fontFamily: "Young Serif, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "clamp(40px, 5.4vw, 62px)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Young Serif, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.25
  title:
    fontFamily: "Figtree, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Figtree, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  reading:
    fontFamily: "Newsreader, Iowan Old Style, Georgia, serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.05em"
rounded:
  chip: "6px"
  control: "10px"
  tab: "12px"
  sheet: "14px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.meadow}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.danger-tint}"
    textColor: "{colors.danger}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
    height: "40px"
  input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "40px"
  chip-your-turn:
    backgroundColor: "{colors.your-turn}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
  chip-their-turn:
    textColor: "{colors.their-turn}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
  chip-queued:
    backgroundColor: "{colors.queued-tint}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
  card:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "20px 22px"
---

# Design System: RP Thread Buddy

## Overview

**Creative North Star: "The Writer's Desk"**

The app is a writer's desk at night. The desk is paper (#EAE2D5) under a lamp: a warm glow at the top of the page sheet (#F6F0E6), which sits lighter than the desk, with cards (#FFFDF9) lighter again. The work happens on a sheet laid over it, slightly crooked, with a second sheet peeking out underneath. Navigation is a set of folder tabs on the left; the active tab joins the sheet you are working on. Optional tools (a focus timer, music, a quick note) sit in a desk rail on the right at wide sizes.

The feel is tactile and playful inside a calm, readable frame. Things respond like objects on a desk: buttons press down, a card settles with a small overshoot when it becomes your turn, the spin wheel spins and lands, ticks and posts arrive one after another. The frame stays plain so the writer's own words and the turn colours carry the personality: type and colour do the expressive work, not decoration. Dark mode is a re-tinted night desk, not an inversion.

Density is moderate. The Dashboard and lists are scannable at a glance on a phone between replies; long-form pages (profiles, the signed-out page) breathe more.

**Key Characteristics:**
- Warm paper ground, one sheet per page, a second sheet behind it.
- Young Serif headlines, Figtree interface text, Newsreader for writing and premises.
- Turn colours as the product's own language: plum for your turn, blue outline for their turn, a quiet brown for "On hold" (stored as `queued`).
- One filled sage button per area; everything else secondary or text.
- Springy, physical motion that switches off completely under reduced motion.

## Colors

A restrained warm-neutral palette with one sage accent and a small set of meaning-carrying turn colours.

### Primary
- **Meadow Sage** (meadow): the accent. Primary buttons, focus-adjacent highlights, progress rings, ticks, the brand mark. Its tint (meadow-tint) marks a selected command or a highlighted row. Desk themes (Tidepool, Lavender hour, Mushroom) swap this accent and its tint, and tint the desk, nav and page to match; cards stay paper.
- **Harbor Ink** (harbor-ink): links, text buttons and the focus ring. Kept separate from the accent so links read as links on any desk theme.

### Secondary
- **Plum, your turn** (your-turn / your-turn-tint): anything you owe. The filled "Your turn" chip, the owed ring arc, the "Your turn" sign-in heading.
- **Harbor Blue, their turn** (their-turn / their-turn-tint): waiting on a partner. Used as an outline chip, never filled, so it reads as quieter than plum.

### Tertiary
- **Fern, new scene** (new-scene / new-scene-tint): new or connected things, success notes.
- **Ledger Brown, on hold** (queued / queued-tint): threads on hold and section bands.
- **Brick, danger** (danger / danger-tint): destructive actions only.

### Neutral
- **Paper** (paper): the page ground under the lamp.
- **Sheet** (sheet): the working surface and cards.
- **Inset and Quiet Sheet** (sheet-inset, sheet-quiet): wells, quiet tabs, secondary surfaces.
- **Ink, Soft Ink, Faint Ink** (ink, ink-soft, ink-faint): body text, secondary text, hints. Faint ink is for hints only, never on tinted surfaces in dark mode (it drops below AA there; use soft ink).
- **Hairline** (hairline, hairline-strong): dividers; the strong hairline outlines form fields.
- **Night desk** (night-paper, night-sheet, night-ink, night-meadow): the dark-mode equivalents. Every light token has a dark counterpart in `src/web/redesign.css`.

### Named Rules
**The Turn Colour Rule.** Plum, blue and brown mean your turn, their turn and on hold. Never use them as decoration or for anything else. In code they are `--turn` (plum `#86506A`, dark `#DDA9C0`), `--wait` and `--dorm`; they stay the same on every desk theme.

**The One Sage Button Rule.** Each region gets at most one filled sage button. Everything else is secondary, text or danger.

**The Tinted Text Rule.** Labels on tinted surfaces use soft ink, not faint ink, so they pass AA in both themes.

## Typography

**Display Font:** Young Serif (with Iowan Old Style, Palatino Linotype, Georgia)
**Body Font:** Figtree (with Segoe UI, system-ui)
**Reading Font:** Newsreader (with Iowan Old Style, Georgia)

**Character:** A sturdy, slightly old-fashioned serif for headings, like a typed title on a manuscript, paired with a friendly humanist sans for controls. Newsreader carries the writer's own words: premises, thread posts, quotes. All three are self-hosted.

### Hierarchy
- **Display** (400, clamp(40px, 5.4vw, 62px), 1.04): page titles and the signed-out headline. One per page.
- **Headline** (400, 20px, 1.25): section and card headings in Young Serif.
- **Title** (600, 15px, 1.3): scene titles, control labels, module headings in Figtree.
- **Body** (400, 16px, 1.55): interface copy. Page descriptions cap at 68ch.
- **Reading** (400, 17px, 1.5): premises, thread posts and character writing in Newsreader.
- **Label** (600, 12px, 0.05em, uppercase only for small section labels): never smaller than 12px.

### Named Rules
**The 12px Floor Rule.** Nothing people read is set below 12px.

**The No Kicker Rule.** No small label sits above a heading. The heading carries its own weight; type information goes after the title, not above it. Exception approved in the 2026-12-22 brief: short uppercase eyebrows (12px minimum) may name a group, such as "Your replies".

## Layout

A three-column desk at wide sizes: folder-tab sidebar (256px), the sheet (fluid), and the desk rail (288px open, 72px collapsed) from 1280px and wider. Between 761px and 1279px there is no rail. At 760px and below the sidebar becomes a top bar plus a five-tab bottom bar, the sheet runs edge to edge with an 8px margin, and a slim focus bar appears above the tab bar while a focus timer runs.

The sheet pads 28px by clamp(18px, 3vw, 44px) on desktop and 20px by 16px on phones. Spacing steps in 4px increments (4, 8, 12, 16, 24, 32); tight groups use 8-12px, sections 18-32px, with more space above a heading than below it. Card grids auto-fill at minmax(330px, 1fr). No page scrolls sideways at any width. On phones the Dashboard folds sorting, filters, characters and partners into one "Sort and filter" line, so the first reply you owe shows without scrolling.

The signed-out page is the exception: a centred sheet (max 1200px) with no sidebar.

## Elevation & Depth

Layered paper. Soft, offset shadows lift the sheet and cards off the paper; the stacked second sheet behind the page adds a physical edge. Dark mode uses deeper, darker shadows rather than lighter surfaces alone.

### Shadow Vocabulary
- **Resting** (`box-shadow: 0 1px 2px rgb(45 41 37/.06), 0 3px 10px rgb(45 41 37/.05)`): cards, posts, the sheet.
- **Lifted** (`box-shadow: 0 2px 4px rgb(45 41 37/.05), 0 12px 26px -10px rgb(45 41 37/.24)`): hover, the sign-in slip, the focused or picked card.
- **Floating** (`box-shadow: 0 4px 8px rgb(45 41 37/.06), 0 30px 60px -22px rgb(45 41 37/.38)`): dialogs, the command menu, the focus timer face.

### Named Rules
**The One Elevation Rule.** A surface declares elevation once: a hairline or a shadow, never both.

**The No Nested Cards Rule.** A card never sits inside another card. Group inner items with a tint or a hairline instead.

### Depth and identity (approved by the owner in the 2026-12-20 redesign handoff)
- **Character colours.** Eight identity colours live in `src/web/lib/character-colors.ts` as data (they are stored per character, like trading-card themes): Terracotta `#B4583A`, Ochre `#A8791F`, Olive `#6E7A2E`, Teal `#2E7D78`, Cornflower `#3F6FA8`, Violet `#7A5AA8`, Rose `#B0476E`, Slate `#5F6B73`. None is a turn colour. A new character is offered the first colour none of the writer's own characters uses; nothing is pre-assigned. The colour reaches the page as `--cc` on the element (avatar, cast chip, scene card edge, character card, swatch) and defaults to the accent.
- **Scene card edge.** The one allowed side stripe: a 4px leading edge in the character's colour on scene cards (and a top edge on character cards), because the identity colour is data, not emphasis.
- **Owed vs waiting.** `--e-owed` lifts your-turn scenes with a shadow tinted by `--cc`; `--e-inset` recesses the waiting section. Hover deepens the shadow. On your-turn cards only the paper behind the content tilts and lifts (`cardTilt`); text and buttons never move under the pointer.
- **Paper dots.** `--dots`: a 16px dot texture under the lamp glow on the page ground.

### Depth upgrade (approved by the owner in the 2026-12-22 brief)
- **Three layers, one light from above.** `--canvas` (desk) < `--well` (page sheet) < `--card`. Every raised surface starts with `--edge`, a 1px top highlight.
- **Elevation.** `--e1` resting cards, `--e2` empty states, ideas and hover, `--e3` dialogs. `--e-owed` is the owed-card shadow mixed from `--cc`; `--e-inset` recesses waiting, on-hold and not-yet-filled areas. Never put a raised shadow on something that is waiting.
- **Character colour.** Set `--cc` on the element that belongs to a character; shadow, card edge, avatar and card portrait follow. It is always chosen by the writer or suggested from colours they have not used, and is never the only sign of status. Public character pages use it too: the card art when there is no portrait, the initials tile, and the line under the page header.
- **Motion that moves.** Tilt (`cardTilt`), filter cascade (30ms a card, 300ms cap), desk-rail unfold (`--motion-slow`), wheel reel (`--motion-wheel`). Gentle, Off and `prefers-reduced-motion` remove all of them. New motion must do the same.
- **Sticky notes.** Parking Lot notes tilt about 0.8° with a strip of tape and straighten on hover or focus. Nowhere else.
- **Settings.** Motion: Full, Gentle (`data-motion="gentle"`: no stagger, tilt, wheel spin or overshoot) or Off (`data-motion="off"`, same as reduced motion). The OS reduced-motion setting always wins. Density: Cozy or Compact (`data-density="compact"` shrinks `--card-pad` and `--card-gap`).
- **Terminology.** "RP" is the one word for a container of characters and threads: "An RP is the group, verse or fandom a character writes in." Threads in none are listed under "No RP yet". Retired: "RP section", "RP space", "Unsorted".

## Shapes

Gently rounded and consistent: chips 6px, controls 10px, tabs 12px, sheets and cards 14px. Trading cards keep their own proportions (640×860) and corner ratio. No side stripes on rounded boxes: emphasis comes from a full hairline, a tint or a leading icon. The one exception is the character-colour edge on scene and character cards (see Depth and identity).

Use the tokens (`--r-chip`, `--r-ctl`, `--r-tab`, `--r-sheet`), never a raw radius. There is no pill radius: count badges and key hints take the chip radius, buttons and toggles the control radius, dialogs and panels the sheet radius. Phone bottom sheets round only their top corners, at the sheet radius.

## Motion

Durations come from tokens in `src/web/redesign.css`, so the reduced-motion block (also at the top of that file) can zero them all: `--motion-fast` 150ms (presses, page-out), `--motion-med` 220ms (drawers, menus), `--motion-slow` 280ms (entrances, page-in), `--motion-long` 520ms (the settle overshoot, the card flip, the reply ring filling, a scene moving). Easing: `--ease-out` for entrances, `--ease-in-out` for position changes, `--ease-settle` for the overshoot. The spin wheel keeps its own `--motion-wheel` (3.6s). Approved 2026-12-04: `--motion-long`.

## Components

### Buttons
Calm at rest, physical on touch.
- **Shape:** gently rounded (10px), 40px tall, 44px on touch screens.
- **Primary:** sage fill with sheet-coloured text, 8px by 16px.
- **Hover / Focus:** a slight brightening and a 1px lift on hover, a press-down on active, a 2px Harbor Ink focus ring.
- **Secondary:** sheet background with a hairline border; hover fills with the inset sheet.
- **Text:** Harbor Ink, underlined with a 3px offset.
- **Danger:** brick text on a brick tint, filling brick on hover. On the thread page Delete is a quiet danger link next to Archive.

### Chips
- **Your turn:** filled plum with sheet text and a speech-bubble icon (a reply is owed).
- **Their turn:** blue text with a 1px blue outline, no fill, and an alarm-clock icon.
- **On hold:** soft ink on the queued tint.
- All chips pair the colour with an icon or label; colour is never the only signal.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** sheet, or the inset sheet for quieter items.
- **Shadow Strategy:** resting; lifted on hover or when picked.
- **Internal Padding:** 12-14px for scene cards, 20-22px for page sections.

### Inputs / Fields
- **Style:** sheet background, strong hairline border, 10px radius, 40px tall.
- **Focus:** a 2px Harbor Ink outline replaces the border colour.
- **Error:** the server's message in a `role="alert"` line under the form. A field left in the wrong format gets a `--danger` border once you leave it, and loses it while you fix it (`:user-invalid`). Keep the submit button usable and say what is missing.
- **Labels:** always visible. A placeholder only shows a format or an example; optional fields say "(optional)" in the label.

### Confirming and icon buttons
- `confirmAction(message, label)`: the message names the thing, the button names the action ("Delete thread"). Never "Confirm" or "OK".
- Buttons with only an icon use `rd-tip`, which shows their `aria-label` on hover and keyboard focus.

### Navigation
Folder-tab drawers in the sidebar, each tinted, that open and close and remember their state. The active page's tab joins the sheet. On phones, a five-tab bottom bar (Dashboard, Parking, Characters, Tools, More) with a More sheet. Ctrl K opens a command menu: a floating sheet with a search field and a list whose active row takes the meadow tint.

### Trading Card (signature)
Each character's collectible card: ten themes held as data, a front and a back, a 520ms flip (`--motion-long`), tilt that follows the pointer (off on touch and reduced motion), and foil and glare layers. Exports as PNG or GIF.

### Scene Move (signature)
When a scene's turn changes ("I replied", "Their reply came in", or Undo), the card glides from its section to its new one with the settle overshoot (520ms) while the other cards close the gap. Built on the browser's View Transitions API; with reduced motion, or in browsers without it, the card simply appears in its new place.

### Reply Run and Spin Wheel (signature)
The Dashboard summary: a ring showing owed against waiting, and a small wheel that spins with a settling overshoot to pick which reply to write next.

### Character mini sites (public pages)
The looks on a character's mini site (`src/shared/site-looks.ts`) are data the writer picks, like the trading-card themes. Their colours, lettering, frames and patterns sit outside this system: they never use the Writer's Desk tokens, and nothing in the app borrows from them. Two rules hold for every look, ready-made or home-made: words sit on a solid surface, never on the gradient or pattern, and text colours are worked out from that surface so contrast stays at 4.5:1 or more.

Every site is **one framed box** (860px at most) on a full background, like the Carrd bios roleplayers already make. Header, menu, pieces and footer are cells of one six-column grid, split by hairlines or small gaps. A cell has no frame of its own, except the light boxes in the `window` layout. A ready-made look brings its frame's layout (`LAYOUTS` in `site-looks.ts`), and a writer can pick another:

| Layout | Frames | Shape |
|---|---|---|
| `banner` | gilt, goldline, parchment, panel | wide picture on top, portrait hanging over it, name, menu strip |
| `side` | stitch, callingcard, taped, folder, plain | tall portrait down the left third; name, menu and the first pieces beside it |
| `window` | window, scallop | old computer or browser window: title bar or tab, menu, content, status strip |

- **Nothing applies by itself.** Only a ready-made look may bring things the writer didn't pick. On a home-made site (`plain`), or once a look's frame is swapped, a frame draws its box and the portrait's edge and nothing else. The page behind the box belongs to the pattern alone. A frame's little pictures, bullets, corner art and drawn scene sit behind `data-trim`, a checkbox under the frames. Every choice has a way back. A home-made site starts with only what was already written, no blank pieces.
- **Header picture.** Optional (`banner`). Without one, the `banner` layout draws a scene from the frame's art, only with its little pictures on; the others leave it out. Words never sit on a picture.
- **Pages.** Up to 8 in the menu, 16 in all. A page can sit under a menu page, one level deep. That menu cell becomes a native `<details>` dropdown, and a slim strip under the menu shows the page's family, so a visitor sees where they are without opening anything. Dropdowns work without JavaScript; `share.js` only closes them on Escape or when you leave.
- **Folds.** Any piece can start open or closed behind its own title. An untitled one borrows a name from `PIECE_TITLES`. Printing shows what is folded.
- **Front door.** With a door word set, the plain address shows one small box (440px): one picture, name, tagline, one button.
- **Buttons.** Solid accent, at least 48px tall. One that leads nowhere is not drawn.
- **No holes.** Half pieces pair up, and one without a partner takes the whole row (`seats` in `site-page.ts`). A short cell beside a tall one gets a small picture at the bottom, only when there is room for it.
- **Type.** One big decorative name. Everything that labels (menu, piece titles, fact labels) is bold, letterspaced capitals at 15px. Body is 16px, left aligned. Titles are a rule, a filled tag or a filled bar, by look.
- **Colour.** Two or three colours, repeated: solid accent with its readable ink, or solid sheet. No text on tints.
- **What Carrd taught us.** A small box reads as made with care; a wide page of loose cards reads as a dashboard. Lead with a big picture. Put the menu inside the box. Dense is fine when cells line up. We leave out its tiny text, justified paragraphs and scroll boxes.

The art in the looks (patterns, frames, ornaments, seals, little pictures) comes from openly licensed work made by people. It is never drawn by AI. Plain CSS shapes such as lines, boxes, shadows and gradients are fine. The files are in `public/site-art/`, and `public/site-art/CREDITS.txt` names the maker, source, licence and changes for each one; every mini site links to it from the footer as "Art credits". To add a piece:

1. Pick one whose licence allows reuse and changes (public domain, CC BY, MIT, OFL). No flags, logos, brands or real people.
2. Clean it: crop to the drawing, no scripts, no links to other files, under 40 KB. Save it in `public/site-art/` and add it to `CREDITS.txt`.
3. Use it in `site-looks.ts` through `art('name')`. One-colour pieces go in a CSS `mask` so they take the writer's colours. Art never carries meaning, never sits over words or controls, and never moves.

`tests/unit/site-page.test.ts` fails when a file is missing, unused or uncredited. Keep each look under 150 KB of art.

**The builder** (`#mini-site/<id>`, `MiniSitePage.tsx`, `rd-site-*`) is a split pane that takes the whole window: a 380px panel beside the real page, or Edit and Preview tabs at 900px and below. The preview is the server's own `renderSite` in a frame without scripts, so it can't drift from the published page. The app's tokens dress the panel; the look dresses only the preview.

## Words

`tests/unit/vocabulary.test.ts` fails if a retired word returns to the interface. Code and API names may differ.

| Say | For | Not |
|---|---|---|
| Thread | one tracked exchange | scene, starter |
| RP | the group, verse or fandom | RP section, RP space, section, Unsorted |
| Your turn / Their turn / On hold | whose move it is | owed or waiting as a status, Queued, Next up |
| Thread title | the name on a card | scene label |
| Premise | what the thread is about | scene summary |
| Writing partner | the person | partner blog, collaborator |
| Partner characters | who they play | partner muse |
| Long wait | a thread past the wait limit | stale |
| Remind me on | the check-back date | check-in, reminder to check back |

## Do's and Don'ts

### Do:
- **Do** keep the Writer's Desk tokens; desk themes may change only the accent, its tint, and the desk, nav and page behind the cards (plus the faint text colour where contrast needs it).
- **Do** use one filled sage button per region.
- **Do** keep turn colours for turn meaning only: plum yours, blue outline theirs, brown on hold.
- **Do** set the writer's words in Newsreader and interface text in Figtree.
- **Do** run motion on the `--motion-*` and `--ease-*` tokens so reduced motion turns it off.
- **Do** keep touch targets at 44px on phones and text at 12px or larger.

### Don't:
- **Don't** put a small label above a heading.
- **Don't** nest cards, or give one surface both a hairline and a shadow.
- **Don't** add a bar down one side of a rounded box.
- **Don't** hard-code colours in components; only canvas export and trading-card themes hold colours as data.
- **Don't** use faint ink on tinted surfaces.
