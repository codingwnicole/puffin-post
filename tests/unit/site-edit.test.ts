import { describe, expect, it } from 'vitest'
import { emptyCharacterProfile, type CharacterProfile } from '../../src/shared/character-profile'
import { newBlock, siteSchema, type SiteBlock } from '../../src/shared/character-site'
import { addPiece, copyPiece, lostButtons, movePage, movePiece, newPage, PAGE_STARTS, pagesInOrder, putUnder, remember, removePage, webAddress, weigh, wrongSections, type PageStart, type Step } from '../../src/web/lib/site-edit'

const page = (id: string, under: string | null = null, blocks: SiteBlock[] = []) => ({ id, name: id, under, blocks })
const site = (...pages: ReturnType<typeof page>[]) => siteSchema.parse({ look: 'plain', pages })
const outline = (value: ReturnType<typeof site>) => pagesInOrder(siteSchema.parse(value)).map(({ id, under }) => under ? `${under}>${id}` : id)
const tree = () => site(page('aaaaaa'), page('bbbbbb'), page('b11111', 'bbbbbb'), page('cccccc'), page('b22222', 'bbbbbb'))

describe('mini site editing', () => {
  it('gives a removed menu page’s place to its first sub-page', () => {
    expect(outline(removePage(tree(), 'bbbbbb'))).toEqual(['aaaaaa', 'b11111', 'b11111>b22222', 'cccccc'])
    expect(outline(removePage(tree(), 'b11111'))).toEqual(['aaaaaa', 'bbbbbb', 'bbbbbb>b22222', 'cccccc'])
  })
  it('takes sub-pages along when their page goes under another', () => {
    expect(outline(putUnder(tree(), 'bbbbbb', 'aaaaaa'))).toEqual(['aaaaaa', 'aaaaaa>bbbbbb', 'aaaaaa>b11111', 'aaaaaa>b22222', 'cccccc'])
    expect(outline(putUnder(tree(), 'b22222', null))).toEqual(['aaaaaa', 'bbbbbb', 'bbbbbb>b11111', 'cccccc', 'b22222'])
  })
  it('moves a page only among its own neighbours', () => {
    expect(outline(movePage(tree(), 'cccccc', -1))).toEqual(['aaaaaa', 'cccccc', 'bbbbbb', 'bbbbbb>b11111', 'bbbbbb>b22222'])
    expect(outline(movePage(tree(), 'b22222', -1))).toEqual(['aaaaaa', 'bbbbbb', 'bbbbbb>b22222', 'bbbbbb>b11111', 'cccccc'])
    expect(outline(movePage(tree(), 'aaaaaa', -1))).toEqual(outline(tree()))
  })
  it('finds buttons left without a page', () => {
    const buttons = { ...newBlock('buttons', 'other'), items: [{ text: 'gang', pageId: 'bbbbbb', link: '' }, { text: 'shop', pageId: '', link: 'https://a.test' }, { text: '', pageId: '', link: '' }] } as SiteBlock
    const start = site(page('aaaaaa', null, [buttons]), page('bbbbbb'))
    expect(lostButtons(start)).toEqual([])
    expect(lostButtons(removePage(start, 'bbbbbb')).map(button => button.text)).toEqual(['gang'])
  })
  it('moves and copies pieces, with a new id for the copy', () => {
    const one = newBlock('note', 'other'), two = newBlock('card', 'other')
    const start = addPiece(site(page('aaaaaa', null, [one])), 'aaaaaa', two)
    expect(movePiece(start, two.id, -1).pages[0].blocks).toEqual([two, one])
    const copied = copyPiece(start, one.id).pages[0].blocks
    expect(copied.map(block => block.kind)).toEqual(['note', 'note', 'card'])
    expect(new Set(copied.map(block => block.id)).size).toBe(3)
  })
  it.each(Object.keys(PAGE_STARTS) as PageStart[])('makes a savable %s page without a name', start => {
    expect(site(newPage(' ', start, 'fantasy')).pages[0].name).not.toBe('')
  })
  it('keeps 30 steps and joins quick changes to one field', () => {
    const step = (group: string, at: number): Step => ({ was: { ...emptyCharacterProfile(), site: { ...tree(), tagline: String(at) } }, group, at })
    let steps: Step[] = []
    for (const at of [0, 500, 1400]) steps = remember(steps, step('title', at))
    expect(steps.map(({ was }) => was.site.tagline)).toEqual(['0'])
    steps = remember(remember(steps, step('text', 1500)), step('text', 2600))
    expect(steps).toHaveLength(3)
    for (let at = 0; at < 40; at++) steps = remember(steps, step('', at))
    expect(steps).toHaveLength(30)
  })
  it('reads web addresses the way people type them', () => {
    expect(['ko-fi.com/me', ' http://a.test ', 'https://a.test/x?y=1#z'].map(webAddress)).toEqual(['https://ko-fi.com/me', 'https://a.test', 'https://a.test/x?y=1#z'])
    expect(['', 'hello', 'javascript:alert(1)', 'me@a.test', 'a b.test', 'a.test\\x'].map(webAddress)).toEqual(['', '', '', '', '', ''])
  })
  it('weighs two copies of a character part by part', () => {
    const copy = (biography: string, introduction = '', tagline = ''): CharacterProfile => ({ ...emptyCharacterProfile(), biography: { enabled: true, text: biography }, introduction: { enabled: true, text: introduction }, site: { ...tree(), tagline } })
    // The site changed here, the biography there: nothing clashes, and the biography isn't counted as changed here later.
    const apart = weigh(copy('old', '', 'mine'), copy('old'), copy('new'))
    expect(apart).toMatchObject({ changed: ['site'], clash: [], base: { biography: { text: 'old' } } })
    expect(weigh(copy('mine'), copy('old'), copy('new')).clash).toEqual(['biography'])
    expect(weigh(copy('same'), copy('old'), copy('same')).clash).toEqual([])
    // Keeping this copy after a clash writes back only what was changed here.
    const mine = copy('mine', 'untouched'), held = copy('new', 'theirs')
    expect(weigh(mine, weigh(mine, copy('old', 'untouched'), held).base, held)).toMatchObject({ changed: ['biography'], clash: [] })
  })
  it('names the sections that cannot be saved', () => {
    const profile = emptyCharacterProfile()
    expect(wrongSections(profile)).toEqual([])
    expect(wrongSections({ ...profile, social: { ...profile.social, username: 'not allowed!' }, personality: { ...profile.personality, traits: ['x'.repeat(61)] } })).toEqual(['personality', 'social'])
  })
})
