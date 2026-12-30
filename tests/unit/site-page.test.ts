import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyCharacterProfile, type CharacterProfile } from '../../src/shared/character-profile'
import { contrast, newBlock, siteSchema, SITE_FRAMES, SITE_LAYOUTS, SITE_LETTERING, SITE_LOOKS, SITE_PATTERNS, type CharacterSite, type SiteBlock } from '../../src/shared/character-site'
import { renderSections } from '../../src/shared/profile-sections'
import { firstPageId, hasPage, renderSite, resolveStyle, type SiteInput } from '../../src/shared/site-page'

const PICTURE = '7b1c8a52-6b0e-4c55-9d0a-0d6b8f1f2a11'
const site = (value: Record<string, unknown>): CharacterSite => siteSchema.parse({ look: 'plain', ...value })
const page = (id: string, name: string, ...blocks: SiteBlock[]) => ({ id, name, blocks })
const sub = (under: string, ...rest: Parameters<typeof page>) => ({ ...page(...rest), under })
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
      block('letter', { title: bad, label: bad, text: bad }), block('buttons', { title: bad, fold: 'open', items: [{ text: bad, pageId: 'bbbbbb', link: '' }] }),
      ...(['introduction', 'biography', 'personality', 'social', 'quotes', 'trivia', 'relationships'] as const).map(section => block('section', { title: bad, section })),
    ), page('bbbbbb', bad, block('note', { text: bad }))] }, { name: bad, profile, pageHref: () => bad, pictureUrl: () => `"${bad}`, portraitUrl: bad })
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('"><x')
    expect(html).not.toContain('<img src</i>')
    expect(html.match(/&lt;img src=x onerror=1&gt;/g)!.length).toBeGreaterThan(50)
  })

  it('shows hints only when the editor asks for them', () => {
    const pages = [page('aaaaaa', 'home', block('note', { text: 'Hello' }), block('badges', {})), page('bbbbbb', 'later')]
    const hinted = render({ pages }, { hint: piece => piece ? `<add ${piece.kind}>` : 'blank page' })
    expect(hinted).toContain('&lt;add badges&gt;')
    expect(hinted).not.toContain('add note')
    expect(hinted).toContain('later')
    expect(render({ pages }, { pageId: 'bbbbbb', hint: () => 'blank page' })).toContain('blank page')
    for (const pageId of [null, 'bbbbbb']) for (const gone of ['class="hint"', 'data-kind="badges"', 'later</span>']) expect(render({ pages }, { pageId })).not.toContain(gone)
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

  it('changes only what the writer picked on a home-made site', () => {
    const pages = [page('aaaaaa', 'home', block('note', { width: 'half', text: 'Hello' }))]
    const bare = (style: object, value = {}) => render({ style, pages, ...value }, { portraitUrl: '/me' })
    const cases = [['frame', SITE_FRAMES], ['pattern', SITE_PATTERNS], ['layout', SITE_LAYOUTS]] as const
    for (const [key, choices] of cases) for (const choice of choices) {
      const same = (html: string) => html.replace(new RegExp(`data-${key}="\\w+"`), '').replace(/piece (lead|full)/, 'piece').replace(/--beside:\d+/, '')
      expect(same(bare({ [key]: choice })), choice).toBe(same(bare({})))
    }
    const outside = (html: string) => html.replace(/@font-face\{.*?\}|--(display|body|ds):[^;}]+/g, '')
    for (const lettering of SITE_LETTERING) expect(outside(bare({ lettering })), lettering).toBe(outside(bare({})))
    expect(render({ door: 'in', pages }, {})).not.toContain('banner drawn')
    // The page behind the box belongs to the pattern alone.
    expect(bare({})).not.toMatch(/\[data-frame=\w+\]\)?::(before|after)|body::after/)
  })

  it('brings everything with a ready-made look, until a part is swapped or switched off', () => {
    const has = (look: string, style = {}) => /<body[^>]* data-trim/.test(render({ look, style }))
    expect(has('spellbook')).toBe(true)
    expect(has('spellbook', { trim: false })).toBe(false)
    expect(has('spellbook', { frame: 'taped' })).toBe(false)
    expect(has('plain')).toBe(false)
    expect(has('plain', { frame: 'taped' })).toBe(false)
    expect(has('plain', { frame: 'taped', trim: true })).toBe(true)
    expect(resolveStyle(site({ look: 'spellbook', style: { frame: 'taped' } }))).toMatchObject({ layout: 'banner', pattern: 'knotwork' })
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

  it('groups sub-pages under their page', () => {
    const hi = block('note', { text: 'Hello' }), blank = block('note', {})
    const pages = [page('aaaaaa', 'home', hi), page('bbbbbb', 'cast', blank), page('cccccc', 'rules', hi), sub('bbbbbb', 'dddddd', 'Ines', hi), sub('cccccc', 'eeeeee', 'Bea', hi), sub('cccccc', 'ffffff', 'blank one', blank)]
    const html = render({ pages }, { pageId: 'eeeeee' })
    const [, menu] = /<nav class="menu"[^>]*>(.*?)<\/nav>/.exec(html)!, [, family] = /<nav class="family" aria-label="rules">(.*?)<\/nav>/.exec(html)!
    expect(menu).toBe('<a href="/p/aaaaaa"><span>home</span></a>'
      + '<details class="more" name="menu"><summary><span>cast</span></summary><ul><li><a href="/p/dddddd"><span>Ines</span></a></li></ul></details>'
      + '<details class="more here" name="menu"><summary><span>rules</span></summary><ul><li><a href="/p/cccccc"><span>rules</span></a></li><li><a href="/p/eeeeee" aria-current="page"><span>Bea</span></a></li></ul></details>')
    expect(family).toBe('<a href="/p/cccccc"><span>rules</span></a><a href="/p/eeeeee" aria-current="page"><span>Bea</span></a>')
    expect(html).not.toContain('blank one')
    expect(render({ pages }, { pageId: 'aaaaaa' })).not.toContain('<nav class="family"')
    expect(render({ pages }, { pageId: 'dddddd' })).not.toContain('<nav class="family"') // nothing to switch to
    expect(firstPageId(siteInput({ pages: [sub('bbbbbb', 'aaaaaa', 'Ines', hi), page('bbbbbb', 'cast', hi)] }))).toBe('bbbbbb')
  })

  it('draws only buttons that lead somewhere', () => {
    const button = (text: string, pageId = '', link = '') => ({ text, pageId, link })
    const buttons = (...items: object[]) => block('buttons', { items })
    const input = siteInput({ pages: [
      page('aaaaaa', 'home', buttons(button('To Ines', 'bbbbbb'), button('Gone', 'zzzzzz'), button('Bare', 'cccccc'), button('Nowhere'), button('', 'bbbbbb'), button('Blog', '', 'https://a.test/"x'))),
      page('bbbbbb', 'Ines', block('note', { text: 'Hello' })), page('cccccc', 'bare', block('note', {})),
      page('dddddd', 'loop', buttons(button('Loop', 'eeeeee'))), page('eeeeee', 'loop too', buttons(button('Loop', 'dddddd'))), page('ffffff', 'hall', buttons(button('Home', 'aaaaaa'))),
    ] })
    expect(renderSite(input).match(/<a class="button".*?<\/a>/g)).toEqual(['<a class="button" href="/p/bbbbbb">To Ines</a>',
      '<a class="button" href="https://a.test/&quot;x" target="_blank" rel="noopener noreferrer">Blog</a>'])
    expect(['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd', 'eeeeee', 'ffffff'].filter(id => hasPage(input, id))).toEqual(['aaaaaa', 'bbbbbb', 'ffffff'])
  })

  it('folds a piece behind a toggle with a name', () => {
    const html = render({ pages: [page('aaaaaa', 'home', block('note', { title: 'Rules', fold: 'closed', text: 'Be kind' }), block('people', { fold: 'open', people: [{ name: 'Ines', role: '', note: '', link: '', pictureId: '' }] }),
      block('section', { section: 'trivia', fold: 'closed' }), block('note', { fold: 'closed' }))] }, { sections: { ...siteInput({}).sections, trivia: '<p>Hums</p>' } })
    expect(html).toContain('<details class="fold"><summary><h2><span>Rules</span></h2></summary><div class="in"><p class="profile-prose">Be kind</p></div></details>')
    expect(html).toContain('<details class="fold" open><summary><h2><span>People</span></h2></summary>')
    expect(html).toContain('<h3>Ines</h3>')
    expect(html.match(/<details class="fold"/g)).toHaveLength(3) // the empty one stays hidden
  })

  it('opens on the front door when there is one', () => {
    const pages = [page('aaaaaa', 'home', block('note', { text: 'Hello' })), page('bbbbbb', 'Ines', block('note', { text: 'Us' }))]
    const door = render({ look: 'cottage', door: 'come in <3', tagline: 'Hush', pages })
    expect(door).toContain('data-layout="door"')
    expect(door).toContain('<a class="button" href="/p/aaaaaa">come in &lt;3</a>')
    expect(door).toContain('Hush')
    expect(door).toContain('<div class="banner drawn">')
    for (const missing of ['Hello', '<nav', '<section']) expect(door).not.toContain(missing)
    expect(render({ door: 'in', banner: PICTURE, pages }, { portraitUrl: '/me' }).match(/<img/g)).toHaveLength(1)
    const inside = render({ door: 'in', pages }, { pageId: 'aaaaaa' })
    expect(inside).toContain('Hello')
    expect(inside).toContain('<title>Wren: home</title>')
    expect(render({ door: 'in' })).not.toContain('data-layout="door"') // nothing to walk into yet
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
