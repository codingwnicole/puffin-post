import type { CharacterProfile, ProfileSection } from './character-profile'
import { PROFILE_SECTION_LABELS } from './character-profile'
import { contrast, readableOn, type CharacterSite, type SiteBlock, type SitePage } from './character-site'
import { escapeHtml } from './html'
import { prose } from './profile-sections'
import { LETTERING, LOOKS, SITE_CSS, type Look } from './site-looks'

export interface ResolvedStyle extends Look {
  paperTo: string | null; paperAngle: number
  word: string     // the accent where it can be read on the sheet, otherwise the ink
  onAccent: string // words on a solid accent, such as a title bar
}

export interface SiteInput {
  profile: CharacterProfile; name: string; pageId: string | null   // null = first page
  portraitUrl: string | null; pictureUrl(id: string): string | null
  pageHref(id: string): string
  cardHtml: string; musicHtml: string; sections: Record<ProfileSection, string>
  head: string; footer: string                                     // share tags, report form
}

/** The look with the writer's own choices on top. Colours are checked again here because they go straight into CSS. */
export function resolveStyle(site: CharacterSite): ResolvedStyle {
  const look = LOOKS[site.look ?? 'plain'], own = site.style
  const hex = (value: string | null) => value && /^#[0-9a-f]{6}$/iu.test(value) ? value : null
  const sheet = hex(own.sheet) ?? look.sheet, accent = hex(own.accent) ?? look.accent
  const ink = hex(own.sheet) ? readableOn(sheet) : look.ink
  return {
    paper: hex(own.paper) ?? look.paper, paperTo: hex(own.paperTo), paperAngle: own.paperAngle, sheet, ink, accent,
    patternColor: hex(own.patternColor) ?? look.patternColor, pattern: own.pattern ?? look.pattern,
    frame: own.frame ?? look.frame, lettering: own.lettering ?? look.lettering,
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

const TAPE = '<svg class="cassette" viewBox="0 0 200 124" aria-hidden="true"><rect class="a" x="2" y="2" width="196" height="120" rx="10"/><rect class="s" x="16" y="14" width="168" height="66" rx="5"/><path class="l" d="M26 28h148M26 37h148"/><rect class="i" x="46" y="46" width="108" height="28" rx="14"/><circle class="s" cx="62" cy="60" r="9"/><circle class="s" cx="138" cy="60" r="9"/><path class="t" d="M62 51v18M53 60h18M138 51v18M129 60h18"/><path class="s" d="M46 122l8-28h92l8 28z"/><circle class="i" cx="72" cy="110" r="4"/><circle class="i" cx="128" cy="110" r="4"/></svg>'

/** One piece's contents, or an empty string when a visitor would find nothing in it. */
function contents(block: SiteBlock, input: SiteInput): string {
  const h = block.title ? 'h3' : 'h2' // names step up a level when the piece has no title above them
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
    case 'section': return input.sections[block.section]
    case 'music': return input.musicHtml && TAPE + input.musicHtml
    case 'card': return input.cardHtml
  }
}

function piece(block: SiteBlock, html: string): string {
  // The social profile brings its own heading, so it only gets a title when the writer gives it one.
  const title = block.title || (block.kind === 'section' && block.section !== 'social' ? PROFILE_SECTION_LABELS[block.section] : '')
  return `<section class="sheet piece ${block.width}" data-kind="${block.kind}">${title && `<h2><span>${e(title)}</span></h2>`}<div class="in">${html}</div></section>`
}

const drawPages = (input: SiteInput) => input.profile.site.pages.map((page: SitePage) => ({ page, html: page.blocks.map(block => {
  const html = contents(block, input)
  return html && piece(block, html)
}).join('') }))

/** Whether a visitor can open this page: it exists and has something on it, so it is in the menu. */
export const hasPage = (input: SiteInput, pageId: string): boolean => drawPages(input).some(({ page, html }) => page.id === pageId && html !== '')

/** The page visitors land on: the first with something on it. */
export const firstPageId = (input: SiteInput): string | undefined => drawPages(input).find(({ html }) => html)?.page.id

/** A whole page of a character's mini site. Pure, so the Worker and the editor's preview draw the same thing. */
export function renderSite(input: SiteInput): string {
  const { name, profile: { site } } = input
  const style = resolveStyle(site)
  const pages = drawPages(input)
  const filled = pages.filter(({ html }) => html)
  const here = pages.find(({ page }) => page.id === input.pageId) ?? filled[0] ?? pages[0]
  const menu = filled.length > 1 ? `<nav class="menu" aria-label="Pages">${filled.map(({ page }) =>
    `<a href="${e(input.pageHref(page.id))}"${page === here?.page ? ' aria-current="page"' : ''}><span>${e(page.name)}</span></a>`).join('')}</nav>` : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(name)}${here && here !== filled[0] ? `: ${e(here.page.name)}` : ''}</title>
${input.head}
<style>${styleSheet(style)}</style>
</head>
<body data-frame="${style.frame}" data-pattern="${style.pattern}">
<div class="wrap">
<header class="sheet top"><i class="deco" aria-hidden="true"></i><div class="in">${input.portraitUrl ? `<span class="portrait"><img src="${e(input.portraitUrl)}" alt=""></span>` : ''}<div class="who"><h1>${e(name)}</h1>${site.tagline && `<p class="tagline">${e(site.tagline)}</p>`}</div></div>${site.stickers.length ? `<span class="stickers" aria-hidden="true">${site.stickers.map(sticker => `<i>${e(sticker)}</i>`).join('')}</span>` : ''}</header>
${menu}
<main>${here?.html ?? ''}</main>
<footer class="sheet foot"><div class="in">${input.footer}</div></footer>
</div>
</body>
</html>`
}
