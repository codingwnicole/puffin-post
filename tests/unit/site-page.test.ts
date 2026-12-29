import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyCharacterProfile, type CharacterProfile } from '../../src/shared/character-profile'
import { contrast, newBlock, siteSchema, SITE_LOOKS, type CharacterSite, type SiteBlock } from '../../src/shared/character-site'
import { renderSections } from '../../src/shared/profile-sections'
import { hasPage, renderSite, resolveStyle, type SiteInput } from '../../src/shared/site-page'

const PICTURE = '7b1c8a52-6b0e-4c55-9d0a-0d6b8f1f2a11'
const site = (value: Record<string, unknown>): CharacterSite => siteSchema.parse({ look: 'plain', ...value })
const page = (id: string, name: string, ...blocks: SiteBlock[]) => ({ id, name, blocks })
const block = (kind: SiteBlock['kind'], value: Record<string, unknown>) => ({ ...newBlock(kind, 'other'), ...value }) as SiteBlock

function siteInput(value: Record<string, unknown>, input: Partial<SiteInput> = {}): SiteInput {
  const profile: CharacterProfile = { ...(input.profile ?? emptyCharacterProfile()), site: site(value) }
  return {
    name: 'Wren', pageId: null, portraitUrl: null, pictureUrl: id => `/m/${id}`, pageHref: id => `/p/${id}`,
    cardHtml: '', musicHtml: '', sections: renderSections(profile, { name: 'Wren', portraitUrl: null, moodboard: '' }), head: '', footer: '', ...input, profile,
  }
}
const render = (value: Record<string, unknown>, input?: Partial<SiteInput>) => renderSite(siteInput(value, input))

describe('character mini sites', () => {
  it.each(SITE_LOOKS)('%s is readable', look => {
    const style = resolveStyle(site({ look }))
    expect(contrast(style.ink, style.sheet)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(style.accent, style.sheet)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(style.onAccent, style.accent)).toBeGreaterThanOrEqual(4.5)
    expect(style.word).toBe(style.accent)
  })

  it('escapes everything a writer types', () => {
    const bad = '<img src=x onerror=1>', short = '<img src'
    const profile = emptyCharacterProfile()
    profile.introduction.text = profile.biography.text = profile.personality.summary = profile.social.bio = bad
    profile.quotes.entries = profile.trivia.entries = profile.relationships.entries = [bad]
    const html = render({ tagline: bad, pages: [page('aaaaaa', bad,
      block('note', { title: bad, text: bad }), block('facts', { title: bad, rows: [{ label: bad, value: bad }] }),
      block('moments', { title: bad, rows: [{ when: bad, text: bad }] }), block('badges', { title: bad, items: [{ text: bad, style: 'ink' }] }),
      block('sliders', { title: bad, rows: [{ left: bad, right: bad, value: 3 }] }),
      block('people', { title: bad, people: [{ name: bad, role: bad, note: bad, link: 'https://a.test/?q="><x', pictureId: '' }] }),
      block('snapshots', { title: bad, pictures: [{ pictureId: PICTURE, caption: bad }] }), block('pockets', { title: bad, items: [{ icon: short, name: bad, note: bad }] }),
      block('messages', { title: bad, with: bad, lines: [{ from: 'them', when: bad, text: bad }, { from: 'me', when: bad, text: bad }] }),
      block('letter', { title: bad, label: bad, text: bad }),
      ...(['introduction', 'biography', 'personality', 'social', 'quotes', 'trivia', 'relationships'] as const).map(section => block('section', { title: bad, section })),
    ), page('bbbbbb', bad, block('note', { text: bad }))] }, { name: bad, profile, pageHref: () => bad, pictureUrl: () => `"${bad}`, portraitUrl: bad })
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('"><x')
    expect(html).not.toContain('<img src</i>')
    expect(html.match(/&lt;img src=x onerror=1&gt;/g)!.length).toBeGreaterThan(50)
  })

  it('hides empty pieces and empty pages', () => {
    const kinds = ['note', 'facts', 'moments', 'badges', 'sliders', 'people', 'snapshots', 'pockets', 'messages', 'letter', 'section', 'music', 'card'] as const
    const html = render({ pages: [
      page('aaaaaa', 'blank page', ...kinds.map(kind => block(kind, { title: `unfilled ${kind}` }))),
      page('bbbbbb', 'about', block('note', { text: 'Hello' }), block('note', { title: 'unfilled note' }), block('facts', { rows: [{ label: 'Age', value: '' }, { label: 'Lives in', value: 'Hull' }] })),
      page('cccccc', 'the gang', block('note', { text: 'Us' })),
    ] })
    expect(html).not.toContain('unfilled')
    expect(html).not.toContain('blank page')
    expect(html).not.toContain('>Age<')
    expect(html).toContain('Hello')
    expect(html).toContain('<dt>Lives in</dt><dd>Hull</dd>')
    expect(html.match(/href="\/p\//g)).toHaveLength(2)
    expect(render({ pages: [page('bbbbbb', 'about', block('note', { text: 'Hello' }))] })).not.toContain('<nav')
  })

  it('marks the page you are on', () => {
    const html = render({ pages: [page('aaaaaa', 'about', block('note', { title: 'Hi', text: 'Hello' })), page('bbbbbb', 'the gang', block('note', { title: 'Us', text: 'All of us' }))] }, { pageId: 'bbbbbb' })
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html).toContain('<a href="/p/bbbbbb" aria-current="page"><span>the gang</span></a>')
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain('<h1>Wren</h1>')
    expect(html).toContain('<h2><span>Us</span></h2>')
    expect(html).not.toContain('Hello')
  })

  it.each(['#FFFFFF', '#000000', '#808080', '#FFFF00'])('keeps any home-made look readable on %s', sheet => {
    const style = resolveStyle(site({ style: { sheet, accent: sheet } }))
    expect(contrast(style.ink, sheet)).toBeGreaterThanOrEqual(4.5)
    expect(style.word).toBe(style.ink)
    expect(contrast(style.onAccent, style.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('draws a gradient only when asked', () => {
    const fill = (style: object) => /--fill:([^;]+);/.exec(render({ style }))![1]
    expect(fill({ paper: '#FF9AA2', paperTo: '#8EC5FC', paperAngle: 135 })).toBe('linear-gradient(135deg, #FF9AA2, #8EC5FC)')
    expect(fill({ paper: '#FF9AA2' })).toBe('#FF9AA2')
  })

  it('dresses messages and letters', () => {
    for (const carrier of ['phone', 'notes', 'letters', 'telegram', 'mirror', 'comms', 'radio']) {
      const html = render({ pages: [page('aaaaaa', 'home', block('messages', { carrier, with: 'Ines', lines: [{ from: 'them', when: '', text: 'Come home' }, { from: 'me', when: 'late', text: 'Soon' }] }))] })
      const body = html.slice(html.indexOf('<body'))
      expect(body).toContain(`data-carrier="${carrier}"`)
      expect(body).toContain('<span class="from">Ines</span>')
      expect(body.match(/class="when"/g)).toHaveLength(1)
      if (carrier === 'telegram') expect(body).not.toMatch(/phone|text message|typing/i)
    }
    for (const dress of ['envelope', 'sealed', 'scroll', 'telegram', 'datafile'])
      expect(render({ pages: [page('aaaaaa', 'home', block('letter', { dress, text: 'Dear you' }))] })).toMatch(new RegExp(`<details class="letter" data-dress="${dress}"><summary>`))
  })

  it('steps names down one heading at a time', () => {
    const people = [{ name: 'Ines', role: '', note: '', link: '', pictureId: '' }], items = [{ icon: '', name: 'Keys', note: '' }]
    const titled = render({ pages: [page('aaaaaa', 'home', block('people', { title: 'Us', people }), block('pockets', { title: 'Bag', items }))] })
    expect(titled).toContain('<h3>Ines</h3>')
    expect(titled).toContain('<h3>Keys</h3>')
    const untitled = render({ pages: [page('aaaaaa', 'home', block('people', { title: '', people }), block('pockets', { title: '', items }))] })
    expect(untitled).toContain('<h2>Ines</h2>')
    expect(untitled).toContain('<h2>Keys</h2>')
    expect(untitled).not.toContain('<h3')
  })

  it('links a person only to an https address', () => {
    const input = siteInput({ pages: [page('aaaaaa', 'home', block('people', { people: [{ name: 'Ines', role: '', note: '', link: '', pictureId: '' }] }))] })
    const person = (input.profile.site.pages[0].blocks[0] as Extract<SiteBlock, { kind: 'people' }>).people[0]
    for (const link of ['javascript:alert(1)', 'http://a.test/', ' https://a.test/']) { person.link = link; expect(renderSite(input)).not.toContain('<a ') }
    person.link = 'HTTPS://a.test/'
    expect(renderSite(input)).toContain('<a href="HTTPS://a.test/" target="_blank" rel="noopener noreferrer">Ines</a>')
  })

  it('knows which pages a visitor can open', () => {
    const input = siteInput({ pages: [page('aaaaaa', 'about', block('note', { text: 'Hello' })), page('bbbbbb', 'bare', block('note', { title: 'Soon' })), page('cccccc', 'song', block('music', {}))] })
    expect(['aaaaaa', 'bbbbbb', 'cccccc', 'zzzzzz'].map(id => hasPage(input, id))).toEqual([true, false, false, false])
    expect(hasPage({ ...input, musicHtml: '<p>La</p>' }, 'cccccc')).toBe(true)
  })

  it('reads sliders aloud and loads only the lettering it uses', () => {
    const html = render({ look: 'scrapbook', pages: [page('aaaaaa', 'home', block('sliders', { rows: [{ left: 'Messy', right: 'tidy', value: 7 }] }))] })
    expect(html).toContain('<span class="hide">Messy to tidy: 7 out of 10</span>')
    expect(html.match(/\.woff2/g)).toHaveLength(1)
    expect(html).toContain('/fonts/caveat-latin-400-normal.woff2')
    expect(render({})).not.toContain('.woff2')
    expect(html).not.toMatch(/<script| on[a-z]+=/)
  })

  it('draws a header picture only when it still exists', () => {
    expect(render({ look: 'velvet', banner: PICTURE })).toContain(`<div class="banner"><img src="/m/${PICTURE}" alt=""></div>`)
    expect(render({ look: 'cottage', banner: PICTURE })).toContain('<div class="banner"><img')
    for (const [look, drawn] of [['velvet', true], ['cottage', false], ['computer', false]] as const) {
      const html = render({ look, banner: PICTURE }, { pictureUrl: () => null })
      expect(html).not.toContain('<img')
      expect(html.includes('<div class="banner drawn"></div>')).toBe(drawn)
    }
    expect(render({ banner: PICTURE }, { pictureUrl: () => '"><script>' })).not.toContain('<script')
  })

  it('leaves no gaps in the box', () => {
    const seats = (look: string, widths: string, portraitUrl: string | null) => [...render({ look, pages: [page('aaaaaa', 'home',
      ...[...widths].map(width => block('note', { width: width === 'h' ? 'half' : 'full', text: 'Hello' })), block('note', { text: '' }))] }, { portraitUrl })
      .matchAll(/<section class="piece (\w+)"/g)].map(match => match[1]).join(' ')
    expect(seats('cottage', 'hhhfhh', '/me')).toBe('lead lead full full half half')
    expect(seats('computer', 'fhh', '/me')).toBe('lead half half')
    expect(seats('cottage', 'hhh', null)).toBe('half half full')
    expect(seats('velvet', 'hfhh', '/me')).toBe('full full half half')
  })

  it('has every piece of art on disk, credited and harmless', () => {
    const files = readdirSync('public/site-art').filter(file => file !== 'CREDITS.txt').sort()
    const credits = readFileSync('public/site-art/CREDITS.txt', 'utf8')
    const used = new Set([...render({}).matchAll(/\/site-art\/([\w-]+\.\w+)/g)].map(match => match[1]))
    expect([...used].sort()).toEqual(files)
    for (const file of files) {
      expect(credits.match(/[\w-]+\.svg/g), file).toContain(file)
      expect(readFileSync(`public/site-art/${file}`, 'utf8'), file).not.toMatch(/<script|<image|<!|foreignObject|\son\w+=|javascript:|href="[^#]|url\((?!["']?#)/i)
    }
  })
})
