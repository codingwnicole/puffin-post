// How a character's Tumblr tag is suggested from their name. Remembered per browser.
const KEY = 'rptb-tag-format'
export const TAG_FORMATS = [
  { id: 'lower', label: 'name in lowercase', apply: (name: string) => name.toLocaleLowerCase() },
  { id: 'typed', label: 'Name as typed', apply: (name: string) => name },
  { id: 'heart', label: '♡ name', apply: (name: string) => '♡ ' + name.toLocaleLowerCase() },
  { id: 'muse', label: 'muse: name', apply: (name: string) => 'muse: ' + name.toLocaleLowerCase() },
] as const
export type TagFormat = typeof TAG_FORMATS[number]['id']

export function readTagFormat(): TagFormat {
  try { const saved = localStorage.getItem(KEY); return TAG_FORMATS.some(format => format.id === saved) ? saved as TagFormat : 'lower' } catch { return 'lower' }
}
export function saveTagFormat(format: TagFormat) { try { localStorage.setItem(KEY, format) } catch { /* private mode: fall back to the default next time */ } }
export function formatTag(name: string, format: TagFormat) {
  const trimmed = name.trim()
  return trimmed ? (TAG_FORMATS.find(item => item.id === format) ?? TAG_FORMATS[0]).apply(trimmed) : ''
}
