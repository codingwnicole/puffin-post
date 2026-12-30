import { z } from 'zod'
import type { CharacterProfile, ProfileSection } from './character-profile'
import type { CardProfile } from '../web/components/TradingCard'
import { WORLDS } from './site-worlds'

// Lives here so `section` pieces can check it without an import loop; character-profile re-exports it.
export const PROFILE_SECTION_ORDER = ['introduction','biography','basics','personality','relationships','wishlist','quotes','songs','trivia','social','quizzes','quicklinks','moodboard'] as const

export const SITE_LOOKS = ['plain','sugar','scrapbook','computer','starlight','cottage','velvet','spellbook','starship','parlour','casefile'] as const
export const SITE_PATTERNS = ['none','gingham','dots','stars','hearts','checks','stripes','diamonds','grid','doodles','knotwork','circuits','wood'] as const
export const SITE_FRAMES = ['plain','scallop','taped','window','goldline','stitch','gilt','parchment','panel','callingcard','folder'] as const
export const SITE_LAYOUTS = ['side','banner','window'] as const
export const SITE_LETTERING = ['plain','cherry-bomb-one','caveat','pixelify-sans','macondo','emilys-candy','almendra','uncial-antiqua','orbitron','im-fell-english','cutive-mono'] as const
export const SITE_WORLDS = ['everyday','fantasy','scifi','period','mystery','other'] as const
export const SITE_STICKERS = ['🌸','🌷','🌙','⭐','✨','💖','🎀','🍓','🍒','🧁','🍄','🌿','🦋','🐈','🐇','🕯️','🗝️','⚔️','🔮','🚀','🪐','🕵️','☕','📚'] as const
const BADGE_STYLES = ['candy','ink','spark','crest','plate'] as const
const CARRIERS = ['phone','notes','letters','telegram','mirror','comms','radio'] as const
const FOLDS = ['none','open','closed'] as const
const DRESSES = ['envelope','sealed','scroll','telegram','datafile'] as const

export type SiteLook = typeof SITE_LOOKS[number]
export type SiteWorld = typeof SITE_WORLDS[number]
export type BadgeStyle = typeof BADGE_STYLES[number]
export type MessageCarrier = typeof CARRIERS[number]
export type LetterDress = typeof DRESSES[number]

const text = (max: number) => z.string().trim().max(max)
const list = <T extends z.ZodType>(item: T, max: number) => z.array(item).max(max)
const colour = z.string().regex(/^#[0-9a-f]{6}$/iu).nullable().default(null)
const id = z.string().regex(/^[a-z0-9]{6}$/u)
// A moodboard item id (crypto.randomUUID), or empty while no picture is chosen.
const pictureId = z.union([z.literal(''), z.string().uuid()])
// Outer whitespace is trimmed like any text; anything hidden inside the address is refused, not cleaned up.
const link = text(2048).refine(value => {
  if (!value) return true
  if (!/^https:\/\//iu.test(value) || /[\s\p{C}\\]/u.test(value)) return false
  try { const url = new URL(value); return !url.username && !url.password } catch { return false }
}, 'Use an https link')

const piece = <K extends string, S extends z.ZodRawShape>(kind: K, shape: S) =>
  z.object({ id, title: text(60), width: z.enum(['half', 'full']), fold: z.enum(FOLDS).default('none'), kind: z.literal(kind), ...shape }).strict()

const blockSchema = z.discriminatedUnion('kind', [
  piece('note', { text: text(1500) }),
  piece('facts', { rows: list(z.object({ label: text(40), value: text(120) }).strict(), 8) }),
  piece('moments', { rows: list(z.object({ when: text(60), text: text(400) }).strict(), 20) }),
  piece('badges', { items: list(z.object({ text: text(28), style: z.enum(BADGE_STYLES) }).strict(), 16) }),
  piece('sliders', { rows: list(z.object({ left: text(40), right: text(40), value: z.number().int().min(0).max(10) }).strict(), 10) }),
  piece('people', { people: list(z.object({ name: text(80), role: text(60), note: text(400), link, pictureId }).strict(), 24) }),
  piece('snapshots', { pictures: list(z.object({ pictureId, caption: text(120) }).strict(), 12) }),
  piece('pockets', { items: list(z.object({ icon: text(8), name: text(60), note: text(160) }).strict(), 16) }),
  piece('messages', { with: text(60), carrier: z.enum(CARRIERS), lines: list(z.object({ from: z.enum(['them', 'me']), when: text(40), text: text(400) }).strict(), 30) }),
  piece('letter', { dress: z.enum(DRESSES), label: text(80), text: text(4000) }),
  piece('section', { section: z.enum(PROFILE_SECTION_ORDER) }),
  piece('buttons', { items: list(z.object({ text: text(40), pageId: z.union([z.literal(''), id]), link }).strict(), 12) }),
  piece('music', {}),
  piece('card', {}),
])

const styleSchema = z.object({
  paper: colour, paperTo: colour,
  paperAngle: z.union([z.literal(0), z.literal(45), z.literal(90), z.literal(135), z.literal(180)]).default(180),
  sheet: colour, accent: colour, patternColor: colour,
  pattern: z.enum(SITE_PATTERNS).nullable().default(null),
  frame: z.enum(SITE_FRAMES).nullable().default(null),
  lettering: z.enum(SITE_LETTERING).nullable().default(null),
  layout: z.enum(SITE_LAYOUTS).nullable().default(null),
  trim: z.boolean().nullable().default(null), // the frame's own little pictures; left alone, only a ready-made look has them
}).strict()

// `under` names the top-level page this one belongs to. One level only.
const pageSchema = z.object({ id, name: text(24).min(1), under: id.nullable().default(null), blocks: list(blockSchema, 20) }).strict()

export const siteSchema = z.object({
  look: z.enum(SITE_LOOKS).nullable().default(null),
  world: z.enum(SITE_WORLDS).default('other'),
  style: styleSchema.prefault({}),
  stickers: list(z.enum(SITE_STICKERS), 8).default([]),
  tagline: text(120).default(''),
  banner: pictureId.default(''),
  door: text(24).default(''), // the word on the front door's button; empty means no front door
  pages: list(pageSchema, 16).default([])
    .refine(pages => new Set(pages.map(page => page.id)).size === pages.length, 'Page ids cannot repeat')
    .refine(pages => pages.filter(page => !page.under).length <= 8, 'A site can have 8 pages in its menu')
    .refine(pages => pages.every(page => !page.under || pages.some(parent => parent.id === page.under && !parent.under)), 'A sub-page has to sit under a page in the menu'),
}).strict()

export type CharacterSite = z.infer<typeof siteSchema>
export type SitePage = CharacterSite['pages'][number]
export type SiteBlock = SitePage['blocks'][number]
export type SiteBlockKind = SiteBlock['kind']

/** What a folded piece is called when the writer gave it no title, so its toggle always has a name. */
export const PIECE_TITLES: Record<Exclude<SiteBlockKind, 'section'>, string> = {
  note: 'A note', facts: 'At a glance', moments: 'Moments', badges: 'Badges', sliders: 'Personality', people: 'People', snapshots: 'Pictures',
  pockets: 'Pockets', messages: 'Messages', letter: 'A letter', buttons: 'Links', music: 'Music', card: 'Trading card',
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => (byte % 36).toString(36)).join('')

export function newBlock(kind: SiteBlockKind, world: SiteWorld): SiteBlock {
  const words = WORLDS[world]
  const base = { id: newId(), title: '', width: 'full' as SiteBlock['width'], fold: 'none' as const }
  switch (kind) {
    case 'note': return { ...base, kind, text: '' }
    case 'facts': return { ...base, kind, title: words.factsTitle, width: 'half', rows: words.facts.map(label => ({ label, value: '' })) }
    case 'moments': return { ...base, kind, title: words.momentsTitle, rows: [{ when: '', text: '' }] }
    case 'badges': return { ...base, kind, width: 'half', items: [{ text: '', style: words.badge }] }
    case 'sliders': return { ...base, kind, rows: [{ left: '', right: '', value: 5 }] }
    case 'people': return { ...base, kind, people: [{ name: '', role: '', note: '', link: '', pictureId: '' }] }
    case 'snapshots': return { ...base, kind, pictures: [{ pictureId: '', caption: '' }] }
    case 'pockets': return { ...base, kind, title: words.pocketsTitle, items: [{ icon: '', name: '', note: '' }] }
    case 'messages': return { ...base, kind, with: '', carrier: words.carrier, lines: [{ from: 'them', when: '', text: '' }] }
    case 'letter': return { ...base, kind, dress: words.dress, label: '', text: '' }
    case 'section': return { ...base, kind, section: 'introduction' }
    case 'buttons': return { ...base, kind, items: [{ text: '', pageId: '', link: '' }] }
    case 'music': case 'card': return { ...base, kind }
  }
}

/** What was written on the trading card, back when it held more than a name and a quote, as pieces for a page. Empty ones are left out. */
export function cardPieces(card: CardProfile, world: SiteWorld): SiteBlock[] {
  const rows = [['Age', card.age], ['Birthday', card.birthdate], ['Likes', card.likes], ['Dislikes', card.dislikes], ['Favorite color', card.favoriteColor === '#b07a9e' ? '' : card.favoriteColor]] // that one is the never-chosen default
    .filter(([, value]) => value.trim()).map(([label, value]) => ({ label, value }))
  const notes = [['Fun facts', card.facts.filter(fact => fact.trim()).join('\n')], ['Notes', card.notes]].filter(([, text]) => text.trim())
  return [
    ...(rows.length ? [{ ...newBlock('facts', world), rows } as SiteBlock] : []),
    ...notes.map(([title, text]) => ({ ...newBlock('note', world), title, text }) as SiteBlock),
    ...([card.song, card.artist, card.playlistUrl, ...card.tracklist].some(value => value.trim()) ? [newBlock('music', world)] : []),
  ]
}

/** A first site: a home page and one for the sections already written, filled with what the card holds. A home-made one starts with only that. */
export function starterSite(look: SiteLook, world: SiteWorld, profile: CharacterProfile, card?: CardProfile): CharacterSite {
  const sections = profile.sectionOrder.filter(key => profile[key].enabled)
  const written = card ? cardPieces(card, world) : [], isFacts = (block: SiteBlock) => block.kind === 'facts'
  const own = look === 'plain'
  const blank = (kind: SiteBlockKind) => own || written.some(block => block.kind === kind) ? [] : [newBlock(kind, world)]
  return siteSchema.parse({ look, world, pages: [
    { id: newId(), name: 'home', blocks: [...blank('facts'), ...written.filter(isFacts), ...blank('badges'), ...blank('note'), ...written.filter(block => !isFacts(block)), ...blank('card')] },
    ...(own && !sections.length ? [] : [{ id: newId(), name: 'more about them', blocks: sections.map(section => ({ ...newBlock('section', world), section })) }]),
  ] })
}

/** True when a visitor would find nothing to read or see. Titles and unanswered labels do not count. */
export function isBlockEmpty(block: SiteBlock): boolean {
  const none = (...values: string[]) => values.every(value => !value.trim())
  switch (block.kind) {
    case 'note': return none(block.text)
    case 'facts': return none(...block.rows.map(row => row.value))
    case 'moments': return none(...block.rows.flatMap(row => [row.when, row.text]))
    case 'badges': return none(...block.items.map(item => item.text))
    case 'sliders': return none(...block.rows.flatMap(row => [row.left, row.right]))
    case 'people': return none(...block.people.flatMap(person => [person.name, person.role, person.note, person.pictureId]))
    case 'snapshots': return none(...block.pictures.flatMap(picture => [picture.pictureId, picture.caption]))
    case 'pockets': return none(...block.items.flatMap(item => [item.icon, item.name, item.note]))
    case 'messages': return none(...block.lines.map(line => line.text))
    case 'letter': return none(block.label, block.text)
    case 'buttons': return block.items.every(item => !item.text || !(item.pageId || item.link))
    case 'section': case 'music': case 'card': return false
  }
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(at => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast between two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

/** Black or white, whichever has more WCAG contrast on this #rrggbb colour. */
export const readableOn = (hex: string): '#000000' | '#ffffff' => contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff'

const siteBlocks = (profile: CharacterProfile) => profile.site.look ? profile.site.pages.flatMap(page => page.blocks) : []

export function publishedPictureIds(profile: CharacterProfile): Set<string> {
  return new Set([profile.site.look ? profile.site.banner : '', ...siteBlocks(profile).flatMap(block =>
    block.kind === 'people' ? block.people.map(person => person.pictureId)
      : block.kind === 'snapshots' ? block.pictures.map(picture => picture.pictureId) : [])].filter(Boolean))
}

export function siteUsesSection(profile: CharacterProfile, key: ProfileSection): boolean {
  return siteBlocks(profile).some(block => block.kind === 'section' && block.section === key)
}
