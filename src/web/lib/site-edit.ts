import { characterProfileSchema, normalizeCharacterProfile, PROFILE_SECTION_LABELS, PROFILE_SECTION_ORDER, type CharacterProfile } from '../../shared/character-profile'
import { newBlock, newId, PIECE_TITLES, type CharacterSite, type SiteBlock, type SitePage, type SiteWorld } from '../../shared/character-site'
import { WORLDS } from '../../shared/site-worlds'
import { api } from './api'

export const MENU_LIMIT = 8, PAGE_LIMIT = 16, PIECE_LIMIT = 20

type Part = keyof CharacterProfile
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export const pickParts = (from: CharacterProfile, parts: Part[]) => Object.fromEntries(parts.map(part => [part, from[part]])) as Partial<CharacterProfile>
export const changedParts = (mine: CharacterProfile, base: CharacterProfile) => (Object.keys(mine) as Part[]).filter(part => !same(mine[part], base[part]))

/** The simple page and the mini site share one draft. Compares this copy, the one it started from and the stored one, part by part.
 *  clash: parts changed both here and there, since `was` when the words are older than base. base: what to count changes from next, so parts left alone here are never written back. */
export function weigh(mine: CharacterProfile, base: CharacterProfile, held: CharacterProfile, was = base) {
  const changed = changedParts(mine, base)
  return { changed, clash: changed.filter(part => !same(held[part], was[part]) && !same(held[part], mine[part])),
    base: { ...base, ...pickParts(held, changed) } }
}

/** Sections with something in them that can't be saved: too long, too many lines, or a character that isn't allowed. */
export const wrongSections = (profile: CharacterProfile) => PROFILE_SECTION_ORDER.filter(section => !characterProfileSchema.shape[section].safeParse(profile[section]).success)

/** Saves what changed here into the character's draft and leaves the rest as it is there now. */
export async function sendProfile(characterId: string, text: string, baseText: string | null) {
  const { draft } = await api<{ draft: Record<string, unknown> | null }>(`/character-profiles/${characterId}`)
  const mine = JSON.parse(text) as CharacterProfile, held = normalizeCharacterProfile(draft ?? {})
  const { changed, clash, base } = weigh(mine, JSON.parse(baseText!) as CharacterProfile, held)
  if (clash.length) return { saved: false as const, text: JSON.stringify(held), savedAt: JSON.stringify(base) }
  await api(`/character-profiles/${characterId}/draft`, 'PUT', { ...draft, ...pickParts(mine, changed) }, { keepalive: true })
  return { saved: true as const, savedAt: text }
}

/** What a piece is called in the editor: its name in the list of things to add. */
const KINDS = { ...PIECE_TITLES, note: 'Note', letter: 'Letter', sliders: 'Sliders', buttons: 'Buttons' }
export const pieceKind = (block: SiteBlock) => block.kind === 'section' ? PROFILE_SECTION_LABELS[block.section] : KINDS[block.kind]
export const pieceName = (block: SiteBlock) => block.title.trim() || (block.kind === 'note' && block.text.trim().slice(0, 30)) || pieceKind(block)

export const swap = <T,>(list: T[], a: number, b: number) => list.map((item, at) => at === a ? list[b] : at === b ? list[a] : item)
const setPages = (site: CharacterSite, pages: SitePage[]): CharacterSite => ({ ...site, pages })
/** The pages a page is listed with: the menu, or the sub-pages of one menu page. */
export const siblings = (site: CharacterSite, page: SitePage) => site.pages.filter(other => other.under === page.under)
export const menuPages = (site: CharacterSite) => site.pages.filter(page => !page.under)
/** Every page as visitors see them listed: each menu page, then the ones under it. */
export const pagesInOrder = (site: CharacterSite) => menuPages(site).flatMap(top => [top, ...site.pages.filter(page => page.under === top.id)])

export const updatePage = (site: CharacterSite, id: string, change: Partial<SitePage>) => setPages(site, site.pages.map(page => page.id === id ? { ...page, ...change } : page))

export function movePage(site: CharacterSite, id: string, by: -1 | 1): CharacterSite {
  const page = site.pages.find(page => page.id === id)!, group = siblings(site, page), other = group[group.indexOf(page) + by]
  return other ? setPages(site, swap(site.pages, site.pages.indexOf(page), site.pages.indexOf(other))) : site
}

/** Takes a page away. Its first sub-page steps into its place in the menu and keeps the others, so the menu never grows past its limit. */
export function removePage(site: CharacterSite, id: string): CharacterSite {
  const heir = site.pages.find(page => page.under === id)
  return setPages(site, site.pages.flatMap(page => page.id === id ? heir ? [{ ...heir, under: null }] : []
    : page === heir ? [] : [page.under === id ? { ...page, under: heir!.id } : page]))
}

/** Puts a page under a menu page, or back in the menu (null). Only one level exists, so its own sub-pages go along beside it. */
export const putUnder = (site: CharacterSite, id: string, under: string | null) =>
  setPages(site, site.pages.map(page => page.id === id || (under && page.under === id) ? { ...page, under } : page))

/** Buttons with words on them that lead to a page that is gone, or nowhere yet. */
export const lostButtons = (site: CharacterSite) => site.pages.flatMap(page => page.blocks.flatMap(block => block.kind === 'buttons'
  ? block.items.filter(item => item.text.trim() && !item.link && !site.pages.some(target => target.id === item.pageId)).map(item => ({ page, text: item.text.trim() })) : []))

const setBlocks = (site: CharacterSite, change: (blocks: SiteBlock[], page: SitePage) => SiteBlock[]) => setPages(site, site.pages.map(page => {
  const blocks = change(page.blocks, page)
  return blocks === page.blocks ? page : { ...page, blocks }
}))
const holding = (id: string, change: (blocks: SiteBlock[], at: number) => SiteBlock[]) => (blocks: SiteBlock[]) => {
  const at = blocks.findIndex(block => block.id === id)
  return at < 0 ? blocks : change(blocks, at)
}
export const updatePiece = (site: CharacterSite, block: SiteBlock) => setBlocks(site, holding(block.id, blocks => blocks.map(old => old.id === block.id ? block : old)))
export const movePiece = (site: CharacterSite, id: string, by: -1 | 1) => setBlocks(site, holding(id, (blocks, at) => blocks[at + by] ? swap(blocks, at, at + by) : blocks))
export const removePiece = (site: CharacterSite, id: string) => setBlocks(site, holding(id, blocks => blocks.filter(block => block.id !== id)))
export const addPiece = (site: CharacterSite, pageId: string, block: SiteBlock) => setBlocks(site, (blocks, page) => page.id === pageId ? [...blocks, block] : blocks)

export const copyPiece = (site: CharacterSite, id: string) => setBlocks(site, holding(id, (blocks, at) => [...blocks.slice(0, at + 1), { ...blocks[at], id: newId() }, ...blocks.slice(at + 1)]))

export const PAGE_STARTS = {
  Empty: () => [],
  Rules: () => [piece('note', 'Rules'), piece('note', 'Please don’t'), piece('note', 'Before you message me')],
  Cast: () => [piece('people', 'The people')],
  Story: (world: SiteWorld) => [piece('note', 'Where it starts'), piece('moments', WORLDS[world].momentsTitle)],
  Gallery: () => [piece('snapshots', 'Pictures')],
} satisfies Record<string, (world: SiteWorld) => SiteBlock[]>
export type PageStart = keyof typeof PAGE_STARTS
const piece = (kind: SiteBlock['kind'], title: string): SiteBlock => ({ ...newBlock(kind, 'other'), title })
export const newPage = (name: string, start: PageStart, world: SiteWorld): SitePage =>
  ({ id: newId(), name: name.trim() || (start === 'Empty' ? 'new page' : start.toLowerCase()), under: null, blocks: PAGE_STARTS[start](world) })

/** One Undo step: everything as it was, and what the change after it was about. */
export type Step = { was: CharacterProfile; group: string; at: number }
/** Changes to the same field without a pause become one step. The 30 latest are kept. */
export function remember(steps: Step[], step: Step): Step[] {
  const last = steps.at(-1)
  return last && step.group && last.group === step.group && step.at - last.at < 1000
    ? [...steps.slice(0, -1), { ...last, at: step.at }] : [...steps, step].slice(-30)
}

/** The address as it will be saved, or '' when it isn't one. People type "ko-fi.com/me", so https:// is added for them. */
export function webAddress(typed: string): string {
  const address = 'https://' + typed.trim().replace(/^https?:\/\//iu, '')
  if (/[\s\p{C}\\]/u.test(address) || address.length > 2048) return ''
  try { const url = new URL(address); return url.hostname.includes('.') && !url.username && !url.password ? address : '' } catch { return '' }
}
