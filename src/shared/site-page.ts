import type { CharacterProfile, ProfileSection } from './character-profile'
import { PROFILE_SECTION_LABELS } from './character-profile'
import { contrast, PIECE_TITLES, readableOn, type CharacterSite, type SiteBlock, type SitePage } from './character-site'
import { escapeHtml } from './html'
import { prose } from './profile-sections'
import { LAYOUTS, LETTERING, LOOKS, SITE_CSS, type Look } from './site-looks'

export interface ResolvedStyle extends Look {
  paperTo: string | null; paperAngle: number
  layout: typeof LAYOUTS[Look['frame']]; trim: boolean // both come with a ready-made look, and only with one
  word: string     // the accent where it can be read on the sheet, otherwise the ink
  onAccent: string // words on a solid accent, such as a title bar
}

export interface SiteInput {
  profile: CharacterProfile; name: string; pageId: string | null   // null = first page
  portraitUrl: string | null; pictureUrl(id: string): string | null
  pageHref(id: string): string
  cardHtml: string; musicHtml: string; sections: Record<ProfileSection, string>
  head: string; footer: string                                     // share tags, report form
  hint?(block: SiteBlock | null): string                           // the editor's preview only: words for an empty piece, or an empty page (null)
}

/** The look with the writer's own choices on top. Colours are checked again here because they go straight into CSS. */
export function resolveStyle(site: CharacterSite): ResolvedStyle {
  const look = LOOKS[site.look ?? 'plain'], own = site.style
  const hex = (value: string | null) => value && /^#[0-9a-f]{6}$/iu.test(value) ? value : null
  const sheet = hex(own.sheet) ?? look.sheet, accent = hex(own.accent) ?? look.accent
  const ink = hex(own.sheet) ? readableOn(sheet) : look.ink, frame = own.frame ?? look.frame
  return {
    paper: hex(own.paper) ?? look.paper, paperTo: hex(own.paperTo), paperAngle: own.paperAngle, sheet, ink, accent,
    patternColor: hex(own.patternColor) ?? look.patternColor, pattern: own.pattern ?? look.pattern,
    frame, layout: own.layout ?? LAYOUTS[look.frame], trim: own.trim ?? (frame !== 'plain' && frame === look.frame), lettering: own.lettering ?? look.lettering,
    word: contrast(accent, sheet) >= 4.5 ? accent : ink, onAccent: readableOn(accent),
  }
}

function styleSheet(style: ResolvedStyle): string {
  const { display, body, scale } = LETTERING[style.lettering]
  const own = style.lettering !== 'plain'
  return `${own ? `@font-face{font-family:'${style.lettering}';src:url(/fonts/${style.lettering}-latin-400-normal.woff2) format('woff2');font-display:swap}` : ''}
:root{color-scheme:only ${readableOn(style.sheet) === '#000000' ? 'light' : 'dark'}}
body{--fill:${style.paperTo ? `linear-gradient(${style.paperAngle}deg, ${style.paper}, ${style.paperTo})` : style.paper};--paper:${style.paper};--sheet:${style.sheet};--ink:${style.ink};--accent:${style.accent};--word:${style.word};--on-accent:${style.onAccent};--pc:${style.patternColor};--display:${own ? `'${style.lettering}',` : ''}${display};--body:${body};--ds:${scale}}
${SITE_CSS}`
}

const e = escapeHtml
/** Wraps the items that have something in them; nothing at all when none do. */
const items = (tag: string, className: string, rows: string[]) => {
  const filled = rows.filter(Boolean).map(row => `<li${row}</li>`).join('')
  return filled && `<${tag} class="${className}">${filled}</${tag}>`
}
const span = (className: string, value: string) => value && `<span class="${className}">${e(value)}</span>`

const TAPE = '<i class="cassette" aria-hidden="true"></i>'

/** The writer's title. Saved sections and folded pieces fall back to a plain one; the social profile brings its own heading. */
const titleOf = (block: SiteBlock) => block.title
  || (block.kind === 'section' ? block.section !== 'social' || block.fold !== 'none' ? PROFILE_SECTION_LABELS[block.section] : ''
    : block.fold !== 'none' ? PIECE_TITLES[block.kind] : '')

/** One piece's contents, or an empty string when a visitor would find nothing in it. `open` holds the pages a button may lead to. */
export function contents(block: SiteBlock, input: SiteInput, open: Set<string>): string {
  const h = titleOf(block) ? 'h3' : 'h2' // names step up a level when the piece has no title above them
  switch (block.kind) {
    case 'note': return prose(block.text)
    case 'facts': {
      const rows = block.rows.filter(row => row.value).map(row => `<div><dt>${e(row.label)}</dt><dd>${e(row.value)}</dd></div>`).join('')
      return rows && `<dl class="facts">${rows}</dl>`
    }
    case 'moments': return items('ol', 'moments', block.rows.map(row => row.when || row.text ? `>${span('when', row.when)}${prose(row.text)}` : ''))
    case 'badges': return items('ul', 'badges', block.items.map(item => item.text && ` data-style="${item.style}"><span>${e(item.text)}</span>`))
    case 'sliders': return items('ul', 'sliders', block.rows.map(row => {
      const ends = [row.left, row.right].filter(Boolean).join(' to ')
      return ends && `><span class="hide">${e(ends)}: ${row.value} out of 10</span><span class="ends" aria-hidden="true"><span>${e(row.left)}</span><span>${e(row.right)}</span></span><span class="track" aria-hidden="true" style="--v:${row.value}"><i></i></span>`
    }))
    case 'people': return items('ul', 'people', block.people.map(person => {
      const picture = person.pictureId && input.pictureUrl(person.pictureId)
      if (!(person.name || person.role || person.note || picture)) return ''
      const face = picture ? `<img src="${e(picture)}" alt="" loading="lazy">` : `<span class="initial" aria-hidden="true">${e([...person.name][0] ?? '?')}</span>`
      const name = /^https:\/\//iu.test(person.link) ? `<a href="${e(person.link)}" target="_blank" rel="noopener noreferrer">${e(person.name || person.role || 'Visit their page')}</a>` : e(person.name)
      return `>${face}<div>${name && `<${h}>${name}</${h}>`}${span('role', person.role)}${prose(person.note)}</div>`
    }))
    case 'snapshots': return items('ul', 'snapshots', block.pictures.map(picture => {
      const url = picture.pictureId && input.pictureUrl(picture.pictureId)
      return url ? `><figure><img src="${e(url)}" alt="${e(picture.caption)}" loading="lazy">${picture.caption && `<figcaption>${e(picture.caption)}</figcaption>`}</figure>` : ''
    }))
    case 'pockets': return items('ul', 'pockets', block.items.map(item => item.icon || item.name || item.note
      ? `><span class="pocket" aria-hidden="true"><i>${e(item.icon)}</i></span><div>${item.name && `<${h}>${e(item.name)}</${h}>`}${prose(item.note)}</div>` : ''))
    case 'messages': {
      const names = { them: block.with || 'Them', me: input.name }
      const lines = items('ol', 'lines', block.lines.map(line => line.text
        && ` data-from="${line.from}"><span class="from">${e(names[line.from])}</span>${span('when', line.when)}<p>${e(line.text).replace(/\n/gu, '<br>')}</p>`))
      return lines && `<div class="messages" data-carrier="${block.carrier}"><p class="with" aria-hidden="true">${e(block.with)}</p>${lines}</div>`
    }
    case 'letter': return block.label || block.text
      ? `<details class="letter" data-dress="${block.dress}"><summary><span class="label">${e(block.label || 'A letter')}</span><span class="cue" aria-hidden="true"></span></summary><div class="paper">${prose(block.text)}</div></details>` : ''
    case 'buttons': return items('ul', 'buttons', block.items.map(({ text, pageId, link }) => !text ? ''
      : open.has(pageId) ? `><a class="button" href="${e(input.pageHref(pageId))}">${e(text)}</a>`
        : /^https:\/\//iu.test(link) ? `><a class="button" href="${e(link)}" target="_blank" rel="noopener noreferrer">${e(text)}</a>` : ''))
    case 'section': return input.sections[block.section]
    case 'music': return input.musicHtml && TAPE + input.musicHtml
    case 'card': return input.cardHtml
  }
}

function piece(block: SiteBlock, html: string, seat: string): string {
  const title = titleOf(block), heading = title && `<h2><span>${e(title)}</span></h2>`, body = `<div class="in">${html}</div>`
  return `<section class="piece ${seat}" data-kind="${block.kind}" id="piece-${block.id}">${block.fold === 'none' ? heading + body
    : `<details class="fold"${block.fold === 'open' ? ' open' : ''}><summary>${heading}</summary>${body}</details>`}</section>`
}

/** Where each piece sits in the box. `lead` pieces go beside the portrait; other halves pair up, and one with no partner takes the whole row. */
function seats(blocks: SiteBlock[], beside: boolean): string[] {
  const half = (at: number) => blocks[at]?.width === 'half'
  const seat = beside ? half(0) && half(1) ? ['lead', 'lead'] : ['lead'] : []
  while (seat.length < blocks.length) seat.push(...half(seat.length) && half(seat.length + 1) ? ['half', 'half'] : ['full'])
  return seat
}

/** Pages with something on them. A page of nothing but buttons counts once one of them leads somewhere, so go round until no more do. */
export function openPages(input: SiteInput): Set<string> {
  const open = new Set<string>()
  for (let before = -1; before < open.size;) {
    before = open.size
    for (const page of input.profile.site.pages) if (page.blocks.some(block => contents(block, input, open))) open.add(page.id)
  }
  return open
}

/** Every page in menu order: each top-level page, then the ones under it. */
function drawPages(input: SiteInput) {
  const { pages } = input.profile.site, open = openPages(input)
  const beside = Boolean(input.portraitUrl) && resolveStyle(input.profile.site).layout !== 'banner'
  const hint = (block: SiteBlock | null) => input.hint ? `<p class="hint">${e(input.hint(block))}</p>` : ''
  return pages.filter(page => !page.under).flatMap(top => [top, ...pages.filter(page => page.under === top.id)]).map((page: SitePage) => {
    const filled = page.blocks.map(block => ({ block, html: contents(block, input, open) || hint(block) })).filter(({ html }) => html)
    const seat = seats(filled.map(({ block }) => block), beside)
    return { page, lead: seat.filter(name => name === 'lead').length, html: filled.map(({ block, html }, at) => piece(block, html, seat[at])).join('') || (input.hint ? `<section class="piece full"><div class="in">${hint(null)}</div></section>` : '') }
  })
}

/** Whether a visitor can open this page: it exists and has something on it, so it is in the menu. */
export const hasPage = (input: SiteInput, pageId: string): boolean => drawPages(input).some(({ page, html }) => page.id === pageId && html !== '')

/** The page visitors land on: the first with something on it. */
export const firstPageId = (input: SiteInput): string | undefined => drawPages(input).find(({ html }) => html)?.page.id

/** A whole page of a character's mini site, or its front door. Pure, so the Worker and the editor's preview draw the same thing. */
export function renderSite(input: SiteInput): string {
  const { name, portraitUrl, profile: { site } } = input
  const pages = drawPages(input)
  const filled = pages.filter(({ html }) => html)
  const enter = site.door && input.pageId === null ? filled[0]?.page : undefined
  const here = enter ? undefined : pages.find(({ page }) => page.id === input.pageId) ?? filled[0] ?? pages[0]
  const style = resolveStyle(site), layout = enter ? 'door' : style.layout
  const banner = site.banner && input.pictureUrl(site.banner)
  // A door leads with one picture: the header picture, else the portrait, else the look's own scene.
  const portrait = !(enter && banner) && portraitUrl, scene = style.trim && (style.layout === 'banner' || (enter && !portrait))

  const to = (page: SitePage) => `<a href="${e(input.pageHref(page.id))}"${page === here?.page ? ' aria-current="page"' : ''}><span>${e(page.name)}</span></a>`
  const families = site.pages.filter(page => !page.under).map(top => ({ top, pages: filled.map(({ page }) => page).filter(page => page === top || page.under === top.id) })).filter(({ pages }) => pages.length)
  const isHome = ({ top }: { top: SitePage }) => top.id === (here?.page.under ?? here?.page.id)
  const menu = !enter && filled.length > 1 ? `<nav class="menu" aria-label="Pages">${families.map(family => family.pages.every(page => page === family.top) ? to(family.top)
    : `<details class="more${isHome(family) ? ' here' : ''}" name="menu"><summary><span>${e(family.top.name)}</span></summary><ul>${family.pages.map(page => `<li>${to(page)}</li>`).join('')}</ul></details>`).join('')}</nav>` : ''
  const home = families.find(isHome)
  const family = menu && home && home.pages.length > 1 ? `<nav class="family" aria-label="${e(home.top.name)}">${home.pages.map(to).join('')}</nav>` : ''
  const rows = layout === 'side' ? 1 + Number(Boolean(menu)) + Number(Boolean(family)) : 0 // what stands beside the portrait before the first piece
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(name)}${here && (site.door || here !== filled[0]) ? `: ${e(here.page.name)}` : ''}</title>
${input.head}
<style>${styleSheet(style)}</style>
</head>
<body data-frame="${style.frame}" data-pattern="${style.pattern}" data-layout="${layout}"${style.trim ? ' data-trim' : ''}${here && here !== (filled[0] ?? pages[0]) ? ' data-inner' : ''} style="--beside:${(here?.lead || 1) + rows}">
<div class="wrap">
<i class="deco" aria-hidden="true"><span>${e(name)}</span></i>
${banner ? `<div class="banner"><img src="${e(banner)}" alt=""></div>` : scene ? '<div class="banner drawn"></div>' : ''}
<header class="top">${portrait ? `<span class="portrait"><img src="${e(portrait)}" alt=""></span>` : ''}<div class="who"><h1>${e(name)}</h1>${site.tagline && `<p class="tagline">${e(site.tagline)}</p>`}</div></header>
${menu}${family}
<main>${enter ? `<p class="enter"><a class="button" href="${e(input.pageHref(enter.id))}">${e(site.door)}</a></p>` : here?.html ?? ''}</main>
<footer class="foot">${input.footer}</footer>
${site.stickers.length ? `<span class="stickers" aria-hidden="true">${site.stickers.map(sticker => `<i>${e(sticker)}</i>`).join('')}</span>` : ''}
</div>
</body>
</html>`
}
