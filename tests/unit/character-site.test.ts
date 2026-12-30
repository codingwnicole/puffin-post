import { describe, expect, it } from 'vitest'
import { characterProfileSchema, emptyCharacterProfile, parsePublicCharacterProfile } from '../../src/shared/character-profile'
import { cardPieces, isBlockEmpty, newBlock, publishedPictureIds, readableOn, SITE_LOOKS, SITE_STICKERS, SITE_WORLDS, siteSchema, siteUsesSection, starterSite, type SiteBlock, type SiteBlockKind } from '../../src/shared/character-site'
import { emptyCard, type CardProfile } from '../../src/web/components/TradingCard'

const KINDS: SiteBlockKind[] = ['note', 'facts', 'moments', 'badges', 'sliders', 'people', 'snapshots', 'pockets', 'messages', 'letter', 'section', 'buttons', 'music', 'card']
const page = (id: string, blocks: unknown[] = []) => ({ id, name: 'home', blocks })
const person = (link: string, pictureId = '') => ({ ...newBlock('people', 'other'), people: [{ name: 'A', role: '', note: '', link, pictureId }] })
const ok = (site: unknown) => characterProfileSchema.safeParse({ site }).success

describe('character site', () => {
  it('reads a profile saved before sites existed', () => {
    const saved = { biography: { enabled: true, text: 'kept' } }
    const profile = parsePublicCharacterProfile(JSON.stringify(saved))
    expect(profile.biography.text).toBe('kept')
    expect(profile.site).toMatchObject({ look: null, world: 'other', pages: [], stickers: [], tagline: '', style: { paper: null, paperAngle: 180 } })
    emptyCharacterProfile().site.pages.push(page('aaaaaa') as never)
    expect(emptyCharacterProfile().site.pages).toEqual([])
  })

  it('rejects what could break a page', () => {
    expect(ok({ pages: [page('aaaaaa', [person('https://example.com/a')])] })).toBe(true)
    expect(ok({ style: { paper: 'red;}' } })).toBe(false)
    expect(ok({ style: { paperTo: 'url(x)' } })).toBe(false)
    for (const link of ['javascript:alert(1)', 'http://example.com', 'https://exa mple.com', 'https://example.com/\nx', 'https://example.com/\u0000', 'https://example.com/\u202e', 'https:example.com', 'https://a@example.com']) {
      expect(ok({ pages: [page('aaaaaa', [person(link)])] }), link).toBe(false)
    }
    expect(ok({ pages: [page('aaaaaa', [person('', 'not-an-id')])] })).toBe(false)
    expect(ok({ pages: Array.from({ length: 9 }, (_, n) => page(`aaaaa${n}`)) })).toBe(false)
    expect(ok({ pages: [page('aaaaaa', Array.from({ length: 21 }, () => newBlock('note', 'other')))] })).toBe(false)
    expect(ok({ pages: [page('aaaaaa'), page('aaaaaa')] })).toBe(false)
    expect(ok({ pages: [page('aaaaaa', [{ ...newBlock('note', 'other'), kind: 'script' }])] })).toBe(false)
    expect(ok({ pages: [page('aaaaaa', [{ ...newBlock('note', 'other'), html: '<b>' }])] })).toBe(false)
    expect(ok({ stickers: Array(9).fill('⭐') })).toBe(false)
  })

  it('keeps sub-pages one level deep under a real page', () => {
    const sub = (id: string, under: string) => ({ ...page(id), under })
    expect(ok({ pages: [sub('bbbbbb', 'aaaaaa'), page('aaaaaa')] })).toBe(true)
    expect(ok({ pages: [page('aaaaaa'), sub('bbbbbb', 'zzzzzz')] })).toBe(false)
    expect(ok({ pages: [sub('aaaaaa', 'aaaaaa')] })).toBe(false)
    expect(ok({ pages: [page('aaaaaa'), sub('bbbbbb', 'aaaaaa'), sub('cccccc', 'bbbbbb')] })).toBe(false)
    const subs = (count: number) => Array.from({ length: count }, (_, n) => sub(`bbbb${n + 10}`, 'aaaaaa'))
    expect(ok({ pages: [page('aaaaaa'), ...subs(15)] })).toBe(true)
    expect(ok({ pages: [page('aaaaaa'), ...subs(16)] })).toBe(false)
  })

  it('reads sites saved without sub-pages, folds or a door', () => {
    const { fold, ...note } = newBlock('note', 'other')
    expect(fold).toBe('none')
    const site = siteSchema.parse({ pages: [page('aaaaaa', [note])] })
    expect(site.door).toBe('')
    expect(site.pages[0]).toMatchObject({ under: null, blocks: [{ fold: 'none' }] })
  })

  it('checks buttons', () => {
    const button = (value: object) => ({ ...newBlock('buttons', 'other'), items: [{ text: 'Go', pageId: '', link: '', ...value }] }) as SiteBlock
    expect(ok({ pages: [page('aaaaaa', [button({ pageId: 'zzzzzz' })])] })).toBe(true) // the page may have been deleted
    expect(ok({ pages: [page('aaaaaa', [button({ link: 'javascript:alert(1)' })])] })).toBe(false)
    expect([button({}), button({ pageId: 'zzzzzz', text: '' }), button({ pageId: 'zzzzzz' }), button({ link: 'https://a.test/' })].map(isBlockEmpty)).toEqual([true, true, false, false])
  })

  it('starts a site with what the card holds, and leaves out what was never written', () => {
    const profile = characterProfileSchema.parse({}), kinds = (card: CardProfile) => starterSite('sugar', 'everyday', profile, card).pages[0].blocks.map(block => block.kind)
    expect(cardPieces(emptyCard(), 'everyday')).toEqual([])
    expect(kinds(emptyCard())).toEqual(['facts', 'badges', 'note', 'card'])
    const card = { ...emptyCard(), age: '34', likes: 'rain', facts: ['Reads too much', '', 'Hums'], notes: 'Keeps the ledger', tracklist: ['Keeper'] }
    expect(kinds(card)).toEqual(['facts', 'badges', 'note', 'note', 'music', 'card'])
    const [facts, fun, notes] = cardPieces(card, 'everyday')
    expect(facts).toMatchObject({ rows: [{ label: 'Age', value: '34' }, { label: 'Likes', value: 'rain' }] })
    expect(fun).toMatchObject({ title: 'Fun facts', text: 'Reads too much\nHums' })
    expect(notes).toMatchObject({ title: 'Notes', text: 'Keeps the ledger' })
  })

  it('starts a site with pieces to fill and nothing invented', () => {
    const profile = characterProfileSchema.parse({ biography: { enabled: true }, quotes: { enabled: true } })
    const site = starterSite('sugar', 'everyday', profile)
    expect(site.pages.map(item => item.name)).toEqual(['home', 'more about them'])
    expect(site.pages[0].blocks.map(block => block.kind)).toEqual(['facts', 'badges', 'note', 'card'])
    expect(site.pages[0].blocks.filter(block => block.kind !== 'card').every(isBlockEmpty)).toBe(true)
    expect(site.pages[1].blocks.map(block => block.kind === 'section' && block.section)).toEqual(['biography', 'quotes'])
    expect(site.tagline).toBe('')
    expect(SITE_STICKERS).toHaveLength(24)
  })

  it('starts a home-made site with only what was already written', () => {
    const kinds = (profile: unknown, card = emptyCard()) => starterSite('plain', 'everyday', characterProfileSchema.parse(profile), card).pages.map(item => item.blocks.map(block => block.kind))
    expect(kinds({})).toEqual([[]])
    expect(kinds({ biography: { enabled: true } }, { ...emptyCard(), age: '34' })).toEqual([['facts'], ['section']])
  })

  it('dresses a new site for its world', () => {
    const facts = newBlock('facts', 'fantasy')
    expect(facts.kind === 'facts' && facts.rows.map(row => row.label)).toEqual(['Species', 'House', 'Sworn to'])
    expect(newBlock('messages', 'scifi')).toMatchObject({ carrier: 'comms' })
    expect(newBlock('messages', 'period')).toMatchObject({ carrier: 'letters' })
  })

  it('hides labels nobody answered', () => {
    expect(isBlockEmpty(newBlock('facts', 'fantasy'))).toBe(true)
    expect(isBlockEmpty(newBlock('music', 'other'))).toBe(false)
    expect(isBlockEmpty(newBlock('card', 'other'))).toBe(false)
  })

  it('allows any piece and look in any world', () => {
    for (const world of SITE_WORLDS) {
      for (const look of SITE_LOOKS) expect(siteSchema.safeParse({ look, world }).success).toBe(true)
      expect(ok({ world, pages: [page('aaaaaa', KINDS.map(kind => newBlock(kind, world)))] })).toBe(true)
    }
  })

  it('picks readable ink', () => {
    expect(readableOn('#14152B')).toBe('#ffffff')
    expect(readableOn('#FFE3EC')).toBe('#000000')
  })

  it('lists only pictures the site uses', () => {
    const one = '11111111-1111-4111-8111-111111111111', two = '22222222-2222-4222-8222-222222222222'
    const snapshots = { ...newBlock('snapshots', 'other'), pictures: [{ pictureId: one, caption: '' }, { pictureId: two, caption: '' }, { pictureId: '', caption: '' }] }
    const pages = [page('aaaaaa', [person('', one), snapshots, { ...newBlock('section', 'other'), section: 'quizzes' }])]
    const profile = characterProfileSchema.parse({ site: { look: 'plain', pages } })
    expect([...publishedPictureIds(profile)]).toEqual([one, two])
    const banner = '33333333-3333-4333-8333-333333333333'
    expect([...publishedPictureIds(characterProfileSchema.parse({ site: { look: 'plain', banner, pages } }))]).toEqual([banner, one, two])
    expect(publishedPictureIds(characterProfileSchema.parse({ site: { banner } })).size).toBe(0)
    expect(siteSchema.safeParse({ banner: 'https://a.test/b.png' }).success).toBe(false)
    expect(siteUsesSection(profile, 'quizzes')).toBe(true)
    expect(siteUsesSection(profile, 'quicklinks')).toBe(false)
    const simple = characterProfileSchema.parse({ site: { pages } })
    expect(publishedPictureIds(simple).size).toBe(0)
    expect(siteUsesSection(simple, 'quizzes')).toBe(false)
  })
})
