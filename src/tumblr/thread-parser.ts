export type ParseConfidence = 'high' | 'medium' | 'low' | 'none'
export type FieldSource = 'explicit_header' | 'structured_metadata' | 'confirmed_character_assignment' | 'high_confidence_tag' | 'blog_fallback' | 'root_starter' | 'learned' | 'own_character' | 'manual' | 'legacy' | 'unresolved'
/** What to store as the reason for a name. The line itself is post text, which Tumblr lets us keep for three days, so it is not stored. */
export const storedEvidence = (field: ParsedField<string[]>) => field.source === 'explicit_header' ? 'A name line in the post' : field.source === 'high_confidence_tag' ? 'A tag on the post' : field.source === 'learned' ? 'Confirmed for this partner before' : ''
export type ParsedField<T> = { value: T | null; source: FieldSource; confidence: ParseConfidence; evidence: string | null }

const unresolved = <T>(): ParsedField<T> => ({ value: null, source: 'unresolved', confidence: 'none', evidence: null })
const plain = (value: string) => value
  .replace(/<\s*(nav|footer|aside)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/giu, ' ')
  .replace(/<\s*blockquote\b[^>]*>[\s\S]*?<\/\s*blockquote\s*>/giu, ' ')
  .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/giu, ' ')
  .replace(/<\s*br\s*\/?\s*>|<\/(?:p|div|li|blockquote|h[1-6])\s*>/giu, '\n')
  .replace(/<[^>]+>/gu, ' ')
  .replace(/&nbsp;|&#160;/giu, ' ')
  .replace(/&amp;/giu, '&').replace(/&quot;/giu, '"').replace(/&#39;|&apos;/giu, "'")
  .replace(/&#(\d+);/gu, (match, n: string) => decodeCodePoint(match, Number(n)))
  .replace(/&#x([\da-f]+);/giu, (match, n: string) => decodeCodePoint(match, parseInt(n, 16)))
  .replace(/[\u200B-\u200D\uFEFF]/gu, '')

function decodeCodePoint(original: string, codePoint: number): string {
  return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : original
}

const key = (value: string) => plain(value).normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// Phrases are not people ("with: a broken heart"). A name with one of the first group in it is dropped; the second
// group is dropped only when it is the whole name, because "Felicity Day" is a person and "Day" on its own may not be.
// Dropping a real name costs one tap to type it. Keeping a phrase puts an invented character in a title.
const NOT_IN_NAMES = new Set('a an the or of to in on at by as is are was be it this that these those i im you your youre my me we us our he she they him her his hers them their who whom what when where why how any anyone anybody everyone everybody someone somebody nobody no one all none open closed please until before after then from for without not but if starter starters reply replies thread threads mutual mutuals follower followers plotted partner partners muse muses character characters oc ocs blog blogs reader user only stranger strangers friend friends family enemy enemies'.split(' '))
const NOT_ALONE = new Set('love war blood death life peace night day morning midnight storm rain silence time home hope ooc ic au verse plot event prompt meme ask asks queue queued drabble tbd tba na unknown here there angst fluff smut violence gore romance drama comedy modern canon fantasy futuristic historical college coffee detective doctor visage face faceclaim musings musing aesthetic aesthetics headcanon headcanons isms wardrobe style study dynamic dynamics playlist inspiration inspo'.split(' '))
const SMALL_CAPS = Object.fromEntries([...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ'].map((letter, index) => [letter, 'abcdefghijklmnopqrstuvwyz'[index]]))
/** Styled letters (bold, script, small caps) read as plain ones, so a decorated header still parses. */
const unstyled = (value: string) => value.normalize('NFKC').replace(/[\u1D00-\u1D22\u0262\u026A\u0274\u0280\u028F\u0299\u029C\u029F\u01EB\uA730\uA731]/gu, letter => SMALL_CAPS[letter] ?? letter)
// "x" and "and" need spaces around them, so "Malcolm X" stays whole.
const JOINER = /\s*(?:[&×+/,;♡♥❤]\uFE0F?|\s(?:x|and)(?=\s))\s*/iu
// Signs people put between two people. A slash, comma or plus also joins a name to a topic ("felix / musings").
const PAIRED = /[×♡♥❤]|\s(?:x)\s/iu, STRONG = /[&×♡♥❤]|\s(?:x|and)\s/giu, LOOSE = /[/,;+]/gu
const lastAt = (value: string, sign: RegExp) => [...value.matchAll(sign)].at(-1)?.index ?? -1
// Small words inside surnames; any other lower-case word after a capital means a phrase ("Iron pans").
const PARTICLES = new Set('van der den de del della di da dos du la le bin bint ibn al el von zu ter ten y af av'.split(' '))
const isLower = (value: string) => value === value.toLocaleLowerCase() && value !== value.toLocaleUpperCase()

function isName(name: string): boolean {
  const words = key(name).split(' ')
  return (name.length >= 2 || /[^\p{Script=Latin}\p{P}]/u.test(name)) && name.length <= 60
    && /^\p{L}[\p{L}\p{M}'’.-]*(?:\s+\p{L}[\p{L}\p{M}'’.-]*){0,3}$/u.test(name)
    && !words.some((word, index) => NOT_IN_NAMES.has(word) && !(word === 'a' && index && index === words.length - 1))
    && !(words.length === 1 && NOT_ALONE.has(words[0]))
    && (isLower(name) || !name.split(/\s+/u).some((word, index) => index && isLower(word) && !PARTICLES.has(word)))
}

/** Stored names that may be shown. The writer's own are taken as typed; older reads also stored phrases, so the rest are checked again. */
export const shownNames = (names: string[], source: string | null | undefined) => source === 'manual' ? names : names.filter(isName)

/** Every part of a line, cleaned. Parts that are not names are still here, so callers can tell a list of names from prose. */
function parts(value: string): string[] {
  return value.split(/[|•·]/u)[0].replace(/@[\p{L}\p{N}_-]+/gu, ' ')
    .replace(/\([^)]*\)/gu, ' ').replace(/[\[\]]/gu, ' ')
    // Label words only lead a value ("muses: …"); stripping them anywhere broke names like "Character A".
    .replace(/^\s*(?:muses?|characters?|cast)\s*:/iu, ' ')
    .replace(/\b(?:ft\.?|featuring)(?=\s)/giu, ' ')
    .split(JOINER)
    .map(name => name.replace(/^[^\p{L}]+|[^\p{L}\p{M}.]+$/gu, '').replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
}

/** "june vale" and "JUNE VALE" are styling; short capitals such as "KJ" may be the name. */
function displayName(name: string): string {
  if (!isLower(name) && !(name === name.toLocaleUpperCase() && name !== name.toLocaleLowerCase() && name.length > 3)) return name
  return name.toLocaleLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_match, before: string, letter: string) => before + letter.toLocaleUpperCase())
}

function headerValue(line: string): { value: string; label: string } | null {
  const cleanLine = line.replace(/^[\p{P}\p{S}\s]+/u, '')
  const colon = /^\s*(who|muses?|characters?|cast|gifted\s+for|for|with)(?:\s*:|\s+[—–-](?=\s))\s*(.{1,180})\s*$/iu.exec(cleanLine)
  if (colon) return { value: colon[2], label: colon[1].toLocaleLowerCase() }
  const prefix = /^\s*(ft\.?|feat\.?|featuring)\s*(?::|—|–|-)?\s+(.{1,180})\s*$/iu.exec(cleanLine)
  if (prefix) return { value: prefix[2], label: prefix[1].toLocaleLowerCase() }
  const starter = /^\s*(?:(?:closed|open|gifted|private)\s+)?starter\s+(?:for|to)\s*(?::|—|–|-)?\s*(.{1,180})\s*$/iu.exec(cleanLine)
  if (starter) return { value: starter[1], label: 'starter for' }
  const gifted = /^\s*gifted\s+for\s*(?::|—|–|-)?\s*(.{1,180})\s*$/iu.exec(cleanLine)
  return gifted ? { value: gifted[1], label: 'gifted for' } : null
}

/** Which of these names is the thread's own character. A shared given name counts, and so does a short form ("Alex" for
 * "Alexander") when nothing matches better. When unsure the name is left out, never passed off as the partner's. */
function ownMatcher(names: string[], assignedName: string): (name: string) => boolean {
  const own = key(assignedName), first = own.split(' ')[0]
  const same = (name: string) => Boolean(own && key(name)) && (key(name) === own || key(name).split(' ')[0] === first)
  if (names.some(same)) return same
  const short = (name: string) => { const given = key(name).split(' ')[0]; return Math.min(given.length, first.length) >= 3 && (given.startsWith(first) || first.startsWith(given)) }
  return name => Boolean(own) && short(name)
}

type Read = { names: string[]; sure: boolean }
const unique = (names: string[]) => [...new Map(names.map(name => [key(name), displayName(name)])).values()]

/** The partner names in one name line. `sure` is false when a person should confirm them first. */
function readLine(line: string, next: string | undefined, own: string): Read | null {
  // A label may sit on its own line with the names below it.
  const alone = next && /^[\p{P}\p{S}\s]*(who|muses|characters|cast)[\p{P}\p{S}\s]*$/iu.exec(line)
  const declared = headerValue(line) ?? (alone ? { value: next, label: 'who' } : null)
  const all = parts(declared?.value ?? line)
  const isOwn = ownMatcher(all, own), hasOwn = all.some(isOwn)
  const names = all.filter(name => !isOwn(name) && isName(name))
  if (!names.length) return null
  if (declared) {
    const value = declared.value.split(/[|•·]/u)[0].replace(/@[\p{L}\p{N}_-]+|\([^)]*\)/gu, ' ')
    const mixed = all.some(isLower) && !all.every(isLower), strong = lastAt(value, STRONG)
    // "who: Felix & June, rooftop bar" and "who: Felix, 24, detective" list more than names. "cast: Felix, June" doesn't.
    const listed = strong >= 0 ? lastAt(value, LOOSE) < strong : /^(?:muses|characters|cast)$/u.test(declared.label) || /\+/u.test(value)
    if (/\d/u.test(value) || mixed) return { names: unique(names), sure: false }
    return { names: unique(names), sure: hasOwn ? listed : all.length === 1 && !isLower(all[0]) && /^(?:who|muse|character|cast)/u.test(declared.label) }
  }
  // No label: only a line that is nothing but names, one of them the thread's own character.
  if (!hasOwn || all.length < 2 || all.some(name => !isOwn(name) && !isName(name)) || !/[&×+/♡♥❤]|\s(?:x|and)\s/iu.test(line)) return null
  if (!isLower(line) && names.some(isLower)) return null
  // "Felix & June" and "Felix & Coffee" look the same, so only signs that pair people are enough on their own.
  return { names: unique(names), sure: PAIRED.test(line) && !/[&/,;+]|\sand\s/iu.test(line) }
}

/** Whether a blog address has this name in it: juneblog has June. */
const blogHasName = (blog: string, name: string) => { const joined = key(name).replace(/ /gu, ''); return joined.length >= 4 && key(blog).replace(/ /gu, '').includes(joined) }

/**
 * One partner's share of the names found. With more writers than names, a name goes to the blog it matches; what is left
 * is only offered, and never to someone when another writer already has it.
 */
export function namesForPartner(found: ParsedField<string[]>, partner: string, others: string[], taken: string[]): ParsedField<string[]> {
  if (!found.value || others.length < found.value.length) return found
  const mine = found.value.filter(name => blogHasName(partner, name))
  if (mine.length) return { ...found, value: mine }
  const left = found.value.filter(name => !taken.some(other => key(other) === key(name)) && !others.some(blog => blogHasName(blog, name)))
  return left.length ? { ...found, value: left, confidence: 'medium' } : unresolved<string[]>()
}

/**
 * Partner characters named in a post's name lines and tags. Story text is never read as a name.
 * High confidence can go in a title. Medium is a suggestion to confirm. `hints` are the partner's blog addresses: a name
 * that is also in one, or in a tag that pairs it with the thread's own character, is confirmed by it.
 */
export function parsePartnerMuses(texts: string[], tags: string[], assignedCharacterName: string, hints: string[] = []): ParsedField<string[]> {
  const inBlog = (name: string) => hints.some(hint => blogHasName(hint, name))
  const pairTags = tags.map(tag => parts(unstyled(plain(tag)))).filter(all => all.length > 1 && all.some(ownMatcher(all, assignedCharacterName)))
  const backedUp = (name: string) => inBlog(name) || pairTags.some(all => all.some(part => key(part) === key(name)))
  let maybe: ParsedField<string[]> | null = null
  for (const text of texts) {
    const lines = unstyled(plain(text)).split(/\r?\n/u).filter(line => line.trim()).slice(0, 30)
    for (const [index, line] of lines.entries()) {
      const read = readLine(line, lines[index + 1], assignedCharacterName)
      if (!read) continue
      const field = { value: read.names, source: 'explicit_header' as const, evidence: line.trim().slice(0, 240) }
      if (read.sure || read.names.every(backedUp)) return { ...field, confidence: 'high' }
      maybe ??= { ...field, confidence: 'medium' }
    }
  }

  // A tag stands alone when it pairs the thread's own character with someone: "convo: felix & june", "felix x june".
  // "felix & june", "felix / june" and "ft. june" could as well be topics, so they are suggestions unless the blog agrees.
  // Tags that disagree are no answer.
  const found: ParsedField<string[]>[] = []
  for (const tag of tags) {
    const text = unstyled(plain(tag)).trim()
    const labelled = /^(?:convo|conversation|pairing|ship)s?\s*[:\-–—]?\s*(.{2,180})$/iu.exec(text)
    const ft = /^(?:ft\.?|feat\.?|featuring)\s+(.{2,180})$/iu.exec(text)
    const all = parts(labelled?.[1] ?? ft?.[1] ?? text)
    const isOwn = ownMatcher(all, assignedCharacterName), hasOwn = all.some(isOwn)
    const names = unique(all.filter(name => !isOwn(name) && isName(name)))
    if (!names.length || (!hasOwn && !ft) || (!labelled && !ft && (all.length < 2 || all.some(name => !isOwn(name) && !isName(name))))) continue
    const paired = hasOwn && !ft && (labelled ? lastAt(text, STRONG) >= 0 && lastAt(labelled[1], LOOSE) < 0 : PAIRED.test(text) && !/[&/,;+]|\sand\s/iu.test(text))
    found.push({ value: names, source: 'high_confidence_tag', confidence: paired || names.every(inBlog) ? 'high' : 'medium', evidence: tag.trim().slice(0, 240) })
  }
  for (const confidence of ['high', 'medium'] as const) {
    const level = found.filter(field => field.confidence === confidence)
    if (new Set(level.map(field => field.value!.map(key).sort().join('|'))).size === 1 && !(confidence === 'medium' && maybe)) return level[0]
    if (level.length && confidence === 'high') return unresolved<string[]>()
  }
  return maybe ?? unresolved<string[]>()
}

export function extractWhere(texts: string[]): ParsedField<string> {
  for (const text of texts) for (const line of plain(text).split(/\r?\n/u).slice(0, 30)) {
    const match = /^\s*(?:where|setting)\s*:\s*(.{2,180})\s*$/iu.exec(line)
    if (match) return { value: match[1].trim(), source: 'explicit_header', confidence: 'high', evidence: line.trim().slice(0, 240) }
  }
  return unresolved<string>()
}

function compact(text: string): string {
  const sentences = text.replace(/\s+/gu, ' ').trim().split(/(?<=[.!?])\s+/u).slice(0, 2).join(' ')
  return sentences.length > 360 ? `${sentences.slice(0, 357).trimEnd()}.` : sentences
}

/** Stable premise from the root starter only. If that post is unavailable, callers should pass no text. */
export function extractStablePremise(rootText: string | null | undefined, where?: string | null): ParsedField<string> {
  const lines = plain(rootText ?? '').split(/\r?\n/u).map(line => line.trim())
    .filter(line => line && !headerValue(line) && !/^\s*(?:where|setting|when|verse|tags?|muses?|characters?|cast|notes?|tw|cw)\s*:/iu.test(line)
      && !/^\s*(?:via|source|reblogged from|written by|posted by|credit|thread by)\s*:/iu.test(line)
      && !/^\s*(?:keep reading|read more|continue reading|tags?:|navigation:)\b/iu.test(line)
      && !/^\s*(?:\[[^\]]*\]|\([^)]*\))\s*$/u.test(line)
      && !/^[\p{P}\p{S}\s]+$/u.test(line))
  const opening = compact(lines.join(' '))
  const combined = [where?.trim().replace(/[.\s]+$/u, ''), opening].filter(Boolean).join('. ')
  const value = combined.length > 360 ? `${combined.slice(0, 357).trimEnd()}.` : combined
  if (!value) return unresolved<string>()
  return { value, source: 'root_starter', confidence: 'high', evidence: value.slice(0, 240) }
}

/** Extracts text authored by the latest poster, not the copied reblog trail. */
export function extractDirectReplyText(voices: Array<{ blogIdentifier: string; text: string }> | undefined, posterBlog: string): string | null {
  const wanted = posterBlog.toLowerCase().replace(/^@/u, '')
  const direct = voices?.find(voice => voice.blogIdentifier.toLowerCase().replace(/^@/u, '') === wanted)?.text
  const cleaned = direct ? plain(direct).replace(/[\t ]+/gu, ' ').replace(/\n\s*/gu, '\n').trim() : ''
  return cleaned || null
}
