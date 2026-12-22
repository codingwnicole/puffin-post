import { describe, expect, it } from 'vitest'
import { extractDirectReplyText, extractStablePremise, extractWhere, namesForPartner, parsePartnerMuses } from '../../src/tumblr/thread-parser'

describe('deterministic Tumblr thread parsing', () => {
  it.each([
    ['who: Ilyas & Mateo', ['Mateo']],
    ['MUSES: Ilyas and Diana', ['Diana']],
    ['characters — Ilyas / Chayton', ['Chayton']],
    ['cast: Ilyas, Yuna, Chayton', ['Yuna', 'Chayton']],
    ['gifted for: Ilyas x Ana', ['Ana']],
    ['for: Ilyas & Alex', ['Alex']],
    ['starter for: Ilyas and Chayton', ['Chayton']],
    ['with: Ilyas + Ana', ['Ana']],
    ['ft. Ilyas × Maëve', ['Maëve']],
    ['featuring: Ilyas & Zoë', ['Zoë']],
    ['✦ WHO: Ilyas Stone & Mara', ['Mara']],
  ])('parses explicit header %s', (header, expected) => {
    const result = parsePartnerMuses([header], [], 'Ilyas')
    expect(result).toMatchObject({ value: expected, source: 'explicit_header', confidence: 'high', evidence: header.trim() })
  })

  it('does not turn prose, placeholders, or generic tags into muse identities', () => {
    expect(parsePartnerMuses(['he writes for you, and later mentions a muse.'], ['ghost threads', 'tags: threads'], 'Ilyas').value).toBeNull()
    expect(parsePartnerMuses(['for: you'], [], 'Ilyas').value).toBeNull()
    expect(parsePartnerMuses(['with: my muse & your muse'], [], 'Ilyas').value).toBeNull()
    expect(parsePartnerMuses(['featuring: ???'], [], 'Ilyas').value).toBeNull()
  })

  it('uses a conversation tag only when it pairs a known assigned character with a partner', () => {
    expect(parsePartnerMuses([], ['convo: mara & ilyas'], 'Ilyas')).toMatchObject({
      value: ['Mara'], source: 'high_confidence_tag', confidence: 'high', evidence: 'convo: mara & ilyas',
    })
    expect(parsePartnerMuses([], ['convo: mara & zoe'], 'Ilyas').value).toBeNull()
    // Label words inside a name are part of the name, not a label to strip.
    expect(parsePartnerMuses([], ['convo: chayton and character a'], 'Character a').value).toEqual(['Chayton'])
    expect(parsePartnerMuses([], ['ilyas threads', 'mara written'], 'Ilyas').value).toBeNull()
    expect(parsePartnerMuses([], ['convo: ilyas & mara', 'pairing: ilyas & zoe'], 'Ilyas')).toMatchObject({ value: null, source: 'unresolved' })
    expect(parsePartnerMuses(['who: Ilyas & Mara'], ['pairing: ilyas & zoe'], 'Ilyas').value).toEqual(['Mara'])
  })

  it.each([
    ['❛ FELIX × JUNE VALE ❜', ['June Vale']],
    ['Felix ♡ June', ['June']],
    ['ᴡʜᴏ: ꜰᴇʟɪx & ᴊᴜɴᴇ', ['June']],
    ['felix x june', ['June']],
    ['who: Felix (@felixblog) & June (@juneblog)', ['June']],
    ['Who: Felix & June | Where: the pier', ['June']],
    ['muse: June', ['June']],
    ['WHO\nFelix, June & Theo', ['June', 'Theo']],
    ['who: Felix & Kaʻiulani', ['Kaʻiulani']],
    ['who: Felix & 蓮', ['蓮']],
    ['who: Felix & Malcolm X', ['Malcolm X']],
    ['with: Felix & Vincent van der Berg', ['Vincent van der Berg']],
  ])('reads %s', (text, expected) => {
    expect(parsePartnerMuses([text], [], 'Felix Hart')).toMatchObject({ value: expected, confidence: 'high' })
  })

  it.each([
    'Love & War', 'with: a broken heart', 'for: anyone who wants it', 'Felix & the rain', 'closed for: @juneblog',
    'who: open to mutuals', 'Felix, please.', 'with: love', 'For: plotted partners only', 'who: you & me',
  ])('never makes a character out of "%s"', text => {
    expect(parsePartnerMuses([text], [], 'Felix').value).toBeNull()
  })

  it('offers a weak clue as a suggestion, and trusts it once a tag or the partner blog agrees', () => {
    for (const text of ['for: June', 'with: June', 'starter for June', 'ft. June', 'felix and june', 'Felix & June', 'felix / june', '𝐟𝐞𝐥𝐢𝐱 & 𝐣𝐮𝐧𝐞'])
      expect(parsePartnerMuses([text], [], 'Felix'), text).toMatchObject({ value: ['June'], confidence: 'medium' })
    expect(parsePartnerMuses(['Felix & June'], ['felix / june'], 'Felix').confidence).toBe('high')
    expect(parsePartnerMuses(['Felix & June'], [], 'Felix', ['juneblog.tumblr.com']).confidence).toBe('high')
    // A topic tag is not a person: "ft. heavy angst", tagged "heavy angst".
    expect(parsePartnerMuses(['for: June'], ['june tag'], 'Felix').confidence).toBe('medium')
    expect(parsePartnerMuses(['for: June'], [], 'Felix', ['june-vale.tumblr.com']).confidence).toBe('high')
    // Two names and neither is the thread's own character: one of them may be a nickname, so ask.
    expect(parsePartnerMuses(['who: Lix & June'], [], 'Felix')).toMatchObject({ value: ['Lix', 'June'], confidence: 'medium' })
    // A sure answer lower down beats a weak one above it.
    expect(parsePartnerMuses(['for: Sam\nwho: Felix & June'], [], 'Felix')).toMatchObject({ value: ['June'], confidence: 'high' })
  })

  it.each([
    ['', 'felix / musings'], ['', 'felix ; visage'], ['', 'felix + headcanons'], ['', 'felix & june / rooftop'], ['', 'felix & coffee'], ['', 'felix / wanderlust'], ['', 'convo: felix / rooftop'],
    ['who: Felix, 24, detective', ''], ['who: Felix, Bartender', ''], ['who: Felix & June, rooftop bar', ''], ['who: Felix & June, Rooftop Bar', ''], ['muses: Felix / modern', ''], ['muses: Felix / wanderlust', ''],
    ['characters: Felix and strangers', ''], ['characters: Felix and shadows', ''], ['Felix & Coffee', ''], ['ft. heavy angst', 'heavy angst'], ['ft. violence', 'violence'], ['Cast-iron pans everywhere.', ''], ['Cast: Iron pans everywhere.', ''],
  ])('never puts a topic in a title: "%s" "%s"', (text, tag) => {
    expect(parsePartnerMuses([text], tag ? [tag] : [], 'Felix').confidence).not.toBe('high')
  })

  it('gives each writer their own name when there are more writers than names', () => {
    const june = parsePartnerMuses(['who: Felix & June'], [], 'Felix')
    expect(namesForPartner(june, 'juneblog', [], [])).toEqual(june)
    expect(namesForPartner(june, 'juneblog', ['theoblog'], [])).toMatchObject({ value: ['June'], confidence: 'high' })
    expect(namesForPartner(june, 'theoblog', ['juneblog'], []).value).toBeNull()
    expect(namesForPartner(june, 'other', ['inkwell'], [])).toMatchObject({ value: ['June'], confidence: 'medium' })
    expect(namesForPartner(june, 'other', ['inkwell'], ['June']).value).toBeNull()
    const both = parsePartnerMuses(['who: Felix, June & Theo'], [], 'Felix')
    expect(namesForPartner(both, 'other', ['inkwell'], [])).toEqual(both)
  })

  it('knows a shortened own name', () => {
    expect(parsePartnerMuses(['who: Alex & June'], [], 'Alexander Reyes')).toMatchObject({ value: ['June'], confidence: 'high' })
    expect(parsePartnerMuses(['who: Ana & Anabel'], [], 'Ana')).toMatchObject({ value: ['Anabel'], confidence: 'high' })
  })

  it('reads pair tags without a label, and offers "ft." tags', () => {
    expect(parsePartnerMuses([], ['felix & june'], 'Felix')).toMatchObject({ value: ['June'], confidence: 'medium', source: 'high_confidence_tag' })
    expect(parsePartnerMuses([], ['felix & june'], 'Felix', ['juneblog'])).toMatchObject({ value: ['June'], confidence: 'high' })
    expect(parsePartnerMuses([], ['felix x june', 'threads'], 'Felix')).toMatchObject({ value: ['June'], confidence: 'high' })
    expect(parsePartnerMuses([], ['felix / ooc'], 'Felix').value).toBeNull()
    expect(parsePartnerMuses([], ['ft. june'], 'Felix')).toMatchObject({ value: ['June'], confidence: 'medium' })
    expect(parsePartnerMuses([], ['felix & june', 'felix & theo'], 'Felix').value).toBeNull()
  })

  it('decodes HTML and preserves Unicode declarations', () => {
    expect(parsePartnerMuses(['<p>✦ Who: Ilyas &amp; Sól</p>'], [], 'Ilyas').value).toEqual(['Sól'])
  })

  it('keeps scene premise tied to root starter setup and excludes metadata', () => {
    const root = '<h2>Where: The old lighthouse</h2><p>Who: Ilyas & Mara</p><p>Rain rattled the glass as Ilyas opened the door.</p><p>They had not spoken since the storm.</p>'
    const laterReply = 'Where: The city hospital\nMara answered the phone.'
    const where = extractWhere([root])
    expect(extractWhere([root, laterReply]).value).toBe(where.value)
    expect(where.value).toBe('The old lighthouse')
    expect(extractStablePremise(root, where.value)).toMatchObject({
      value: 'The old lighthouse. Rain rattled the glass as Ilyas opened the door. They had not spoken since the storm.',
      source: 'root_starter', confidence: 'high',
    })
    expect(extractStablePremise(null).value).toBeNull()
  })

  it('extracts only the selected poster direct contribution, never copied trail text', () => {
    const voices = [
      { blogIdentifier: 'partner.tumblr.com', text: '<p>The newest reply is here.</p><blockquote>Copied earlier reply.</blockquote><p>My response follows it.</p>' },
      { blogIdentifier: 'starter.tumblr.com', text: '<p>Old starter text.</p>' },
    ]
    expect(extractDirectReplyText(voices, 'partner.tumblr.com')).toBe('The newest reply is here.\nMy response follows it.')
    expect(extractDirectReplyText(voices, 'partner.tumblr.com')).not.toContain('Copied earlier reply')
    expect(extractDirectReplyText(voices, 'missing.tumblr.com')).toBeNull()
    expect(extractDirectReplyText([], 'partner.tumblr.com')).toBeNull()
  })
})
