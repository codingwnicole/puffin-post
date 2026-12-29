import { describe, expect, it } from 'vitest'
import { renderPage } from '../../src/routes/public-share'
import { emptyCard, THEMES } from '../../src/web/components/TradingCard'
import { emptyCharacterProfile } from '../../src/shared/character-profile'

const share = { id: 's', workspaceId: 'w', characterId: 'c', slug: 'publicslug', style: 'card' as const, showMoodboard: 1, showPlaylist: 1, showStats: 1, indexable: 0, previewObjectKey: null, disabledByModerator: 0, publicProfileJson: '{}', publicProfilePublishedAt: null }
const char = { name: 'Wren', color: null, iconObjectKey: null, portraitObjectKey: null, cardJson: null }
const stats = { total: 3, mine: 2, theirs: 1, rps: ['Tortuga Harbor', 'The Pit & Beyond'] }
const card = { ...emptyCard(), playlistUrl: 'https://open.spotify.com/playlist/1234567890123456789012', boardUrl: 'https://www.pinterest.com/wren/moodboard/' }

describe('public profile presentation', () => {
  it.each(Object.keys(THEMES) as Array<keyof typeof THEMES>)('uses the saved %s card palette rather than the viewer theme', theme => {
    const html = renderPage(share, char, { ...card, theme }, stats, [], 'https://example.test')
    expect(html).toContain(`--paper:${THEMES[theme].bg[1]}`)
    expect(html).toContain(`--sheet:${THEMES[theme].panel[0]}`)
    expect(html).toContain(`--ink:${THEMES[theme].ink}`)
    expect(html).toContain(`--accent:${THEMES[theme].accent}`)
  })
  it("shows the character's own color, and ignores a stored value that isn't a color", () => {
    const own = renderPage(share, { ...char, color: '#2E7D78' }, card, stats, [], 'https://example.test')
    expect(own).toContain('fill="#2E7D78"')
    expect(own).toContain('--cc:#2E7D78')
    expect(renderPage({ ...share, style: 'stats' }, { ...char, color: '#2E7D78' }, card, stats, [], 'https://example.test')).toContain('--cc:#2E7D78')
    const bad = renderPage(share, { ...char, color: 'red;}body{display:none' }, card, stats, [], 'https://example.test')
    expect(bad).not.toContain('display:none}body')
    expect(bad).toBe(renderPage(share, char, card, stats, [], 'https://example.test'))
  })
  it('loads Spotify immediately, stretches the board, and labels turns from the owner perspective', () => {
    const html = renderPage(share, char, card, stats, [], 'https://example.test')
    expect(html).toMatch(/<iframe src="https:\/\/open.spotify.com\/embed\/playlist\//)
    expect(html).not.toContain('Load the Spotify player')
    expect(html).toContain('title="Pinterest moodboard"')
    expect(html).toContain('min-height:580px;height:100%')
    expect(html).toContain('>my turn<')
    expect(html).toContain('MY TURN')
    expect(html).toContain('class="rp-divider"')
    expect(html).not.toMatch(/Stories woven in/i)
    expect(html).toContain('The Pit &amp; Beyond')
    expect(html).not.toMatch(/your turn/i)
  })
  it('shows only the full card name as an italic heading', () => {
    const html = renderPage(share, char, { ...card, nickname: 'Wren Marlowe' }, stats, [], 'https://example.test')
    expect(html).toContain('<h1 class="hero-name"><em>Wren Marlowe</em></h1>')
    expect(html).not.toContain('<p class="hero-nickname">')
  })
  it('still honors the owner’s hidden playlist and moodboard settings', () => {
    const html = renderPage({ ...share, showPlaylist: 0, showMoodboard: 0 }, char, card, stats, [], 'https://example.test')
    expect(html).not.toMatch(/<iframe/)
  })
  it('renders explicitly enabled character sections in the chosen order', () => {
    const profile = emptyCharacterProfile()
    profile.sectionOrder = ['biography', 'introduction', ...profile.sectionOrder.filter(section => !['biography', 'introduction'].includes(section))]
    profile.biography = { enabled: true, text: 'Biography text.' }
    profile.introduction = { enabled: true, text: 'Introduction text.' }
    const html = renderPage(share, char, card, stats, [], 'https://example.test', { profile })
    expect(html.indexOf('>Biography</h2>')).toBeLessThan(html.indexOf('>Introduction</h2>'))
  })
  it('reuses the approved character portrait in a fictional social mini-profile', () => {
    const profile = emptyCharacterProfile()
    profile.social = { ...profile.social, enabled: true, displayName: 'Wren online' }
    const html = renderPage(share, { ...char, portraitObjectKey: 'portrait' }, card, stats, [], 'https://example.test', { profile })
    expect(html).toContain('src="/c/publicslug/portrait" alt="" style="float:right;width:56px')
    expect(html).toContain('A fictional character profile. It is not connected to a real social account.')
  })})

it('keeps the standalone moodboard for older published profiles', () => {
  const snapshot = { ...share, publicProfilePublishedAt: '2026-12-04', publicProfileJson: '{"biography":{"enabled":true,"text":"Old biography"}}' }
  const html = renderPage(snapshot, char, emptyCard(), stats, [{ id: 'image', kind: 'image', pinId: null }], 'https://example.test')
  expect(html).toContain('/c/publicslug/m/image')
  expect(html.indexOf('>Moodboard</h2>')).toBeLessThan(html.indexOf('>Biography</h2>'))
})

it('renders an explicit moodboard once at its configured position, including the saved board embed', () => {
  const snapshot = { ...share, publicProfilePublishedAt: '2026-12-04', publicProfileJson: JSON.stringify({
    sectionOrder: ['biography', 'moodboard', 'introduction'],
    biography: { enabled: true, text: 'Biography text' },
    introduction: { enabled: true, text: 'Intro text' },
    moodboard: { enabled: true },
  }) }
  const html = renderPage(snapshot, char, card, stats, [{ id: 'image', kind: 'image', pinId: null }], 'https://example.test')
  expect(html.match(/>Moodboard<\/h2>/g)).toHaveLength(1)
  expect(html).toContain('title="Pinterest moodboard"')
  expect(html.indexOf('>Biography</h2>')).toBeLessThan(html.indexOf('>Moodboard</h2>'))
  expect(html.indexOf('>Moodboard</h2>')).toBeLessThan(html.indexOf('>Introduction</h2>'))
})

it('hides an explicitly disabled moodboard despite a stale legacy flag', () => {
  const snapshot = { ...share, publicProfilePublishedAt: '2026-12-04', publicProfileJson: '{"moodboard":{"enabled":false}}' }
  const html = renderPage(snapshot, char, card, stats, [{ id: 'image', kind: 'image', pinId: null }], 'https://example.test')
  expect(html).not.toContain('>Moodboard</h2>')
})

it('shows the want to write list only when on and filled, and escapes it', () => {
  const profile = emptyCharacterProfile()
  const render = () => renderPage(share, char, card, stats, [], 'https://example.test', { profile })
  profile.wishlist = { enabled: true, entries: [] }
  expect(render()).not.toContain('>Want to write</h2>')
  profile.wishlist = { enabled: false, entries: ['<b>enemies</b>'] }
  expect(render()).not.toContain('>Want to write</h2>')
  expect(render()).not.toContain('enemies')
  profile.wishlist.enabled = true
  expect(render()).toContain('>Want to write</h2>')
  expect(render()).toContain('&lt;b&gt;enemies&lt;/b&gt;')
  expect(render()).not.toContain('<b>enemies</b>')
})

// Written by the page as it was before its sections moved to shared/profile-sections.
it("leaves today's page as it was", () => {
  const profile = emptyCharacterProfile()
  for (const key of Object.keys(profile) as Array<keyof typeof profile>) if (typeof profile[key] === 'object' && 'enabled' in profile[key]) profile[key].enabled = true
  profile.introduction.text = 'Hello & <welcome>\nCome in'
  profile.basics.age = '27'
  profile.personality.summary = 'Kind'
  profile.personality.traits = profile.wishlist.entries = profile.trivia.entries = ['One', 'Two']
  profile.quotes.entries = ['Well.']
  profile.social = { ...profile.social, username: 'wren', followers: 1200, posts: ['First'] }
  const html = renderPage({ ...share, showStats: 0 }, { ...char, portraitObjectKey: 'k' }, emptyCard(), stats, [], 'https://example.test', {
    profile, quicklinks: [{ label: 'Tag', url: 'https://a.test/?a&b' }, { label: 'Bad', url: 'javascript:alert(1)' }],
    quizzes: [{ quizTitle: 'Which tree?', resultTitle: 'Oak', resultText: 'Sturdy', completedAt: '2026-01-02T00:00:00Z', sourceUrl: 'https://b.test/' }],
  })
  expect(html.slice(html.indexOf('<div class="content-grid">'), html.indexOf('<footer')).replaceAll('<section', '\n<section')).toMatchInlineSnapshot(`
    "<div class="content-grid">
    <section class="section profile-module"><h2 class="section-title">Introduction</h2><p class="profile-prose">Hello &amp; &lt;welcome&gt;<br>Come in</p></section>
    <section class="section profile-module"><h2 class="section-title">Character details</h2><div class="detail-grid"><div class="detail-item"><span class="detail-label">Age</span><span>27</span></div></div></section>
    <section class="section profile-module"><h2 class="section-title">Personality</h2><p class="profile-prose">Kind</p></section>
    <section class="section profile-module"><h2 class="section-title">Traits</h2><ul class="profile-list"><li>One</li><li>Two</li></ul></section>
    <section class="section profile-module"><h2 class="section-title">Want to write</h2><ul class="profile-list"><li>One</li><li>Two</li></ul></section>
    <section class="section profile-module"><h2 class="section-title">Character quotes</h2><blockquote class="profile-quote">&ldquo;Well.&rdquo;</blockquote></section>
    <section class="section profile-module"><h2 class="section-title">Trivia &amp; headcanons</h2><ul class="profile-list"><li>One</li><li>Two</li></ul></section>
    <section class="section profile-module fictional-profile" style="--profile-accent:#687e70"><img src="/c/publicslug/portrait" alt="" style="float:right;width:56px;height:56px;margin:0 0 10px 12px;border-radius:50%;object-fit:cover;border:1px solid var(--line)"><p class="eyebrow">Fictional short-post profile</p><h2>Wren</h2><p class="profile-handle">@wren</p><p class="profile-counts">1,200 followers</p><ul class="profile-feed"><li>First</li></ul><p class="field-help">A fictional character profile. It is not connected to a real social account.</p></section>
    <section class="section profile-module"><h2 class="section-title">Quizzes &amp; results</h2><div class="profile-quiz-list"><article><h3>Oak</h3><p class="detail-label">Which tree?</p><p class="profile-prose">Sturdy</p><time datetime="2026-01-02T00:00:00Z">Jan 2, 2026</time><p><a href="https://b.test/" target="_blank" rel="noopener noreferrer">Open quiz source</a></p></article></div></section>
    <section class="section profile-module"><h2 class="section-title">Quick links</h2><ul class="profile-list"><li><a href="https://a.test/?a&amp;b" target="_blank" rel="noopener noreferrer">Tag</a></li></ul></section></div>
    "
  `)
})
