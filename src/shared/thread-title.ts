// Thread titles made from character names. Pure, and shared by the Worker (which stores them) and the add form (which previews them).
export const TITLE_JOINERS = ['×', '&'] as const
export type TitleJoiner = typeof TITLE_JOINERS[number]
/** Stands in for a partner character nobody has named. */
export const UNNAMED = '?'
const MAX_NAMES = 200

export interface TitleRow {
  id: string
  /** The thread's own character. */
  own: string
  /** Partner names in the order they joined; `@blog` stands in for a character nobody has named. */
  partners: string[]
  label: string
  tags: string[]
  startedAt: string
}

const same = (name: string) => name.normalize('NFKC').toLocaleLowerCase().trim()
const distinct = (names: string[]) => names.filter((name, index) => names.findIndex(other => same(other) === same(name)) === index)

export function composeTitle(own: string, partners: string[], joiner: string = '×'): string {
  const names = distinct([own, ...partners].map(name => name.trim()).filter(Boolean))
  if (names.length < 2) names.push(UNNAMED)
  let kept = names.length
  while (kept > 2 && names.slice(0, kept).join(` ${joiner} `).length > MAX_NAMES) kept--
  return names.slice(0, kept).join(` ${joiner} `) + (kept < names.length ? ` + ${names.length - kept} more` : '')
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
// Tags that name the thread or its setting. Other tags ("ooc", "queue") say nothing about which thread this is.
const SCENE_TAG = /^(?:thread|scene|plot|event|verse|v|au)\s*[:;.–—-]\s*(.{2,40})$/iu

/**
 * Titles for every thread in a workspace. Threads with the same characters each get a short tail: the writer's label,
 * else a scene tag the others don't share, else the date it started. `names` is the title without its tail.
 */
export function threadTitles(rows: TitleRow[], joiner: string = '×'): Map<string, { title: string; names: string }> {
  const groups = new Map<string, TitleRow[]>()
  for (const row of rows) {
    const group = same(composeTitle(row.own, row.partners))
    groups.set(group, [...groups.get(group) ?? [], row])
  }
  const result = new Map<string, { title: string; names: string }>()
  for (const group of groups.values()) {
    group.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    const scenes = group.map(row => row.tags.flatMap(tag => SCENE_TAG.exec(tag)?.[1].trim() ?? [])
      .filter(scene => ![row.own, ...row.partners].some(name => same(scene).includes(same(name)))).sort())
    const years = new Set(group.map(row => row.startedAt.slice(0, 4)))
    const used = new Map<string, number>()
    for (const [index, row] of group.entries()) {
      let tail = row.label.trim()
      if (!tail && group.length > 1) {
        const [year, month, day] = row.startedAt.slice(0, 10).split('-')
        tail = scenes[index].find(scene => !scenes.some((other, at) => at !== index && other.some(value => same(value) === same(scene))))
          ?? `${Number(day)} ${MONTHS[Number(month) - 1]}${years.size > 1 ? ` ${year}` : ''}`
      }
      if (tail) {
        const count = (used.get(same(tail)) ?? 0) + 1
        used.set(same(tail), count)
        if (count > 1) tail += `, no. ${count}`
      }
      result.set(row.id, { title: composeTitle(row.own, row.partners, joiner) + (tail ? ` — ${tail}` : ''), names: composeTitle(row.own, row.partners) })
    }
  }
  return result
}

/** Screen readers say "times" for ×, and some skip it. This is the same title in words. */
export function spokenTitle(title: string): string {
  if (!title.includes(' × ')) return title
  const [names, ...tail] = title.split(' — ')
  const words = names.split(' × ').map(name => name === UNNAMED ? 'a character not named yet' : name)
  return [`${words.slice(0, -1).join(', ')} and ${words.at(-1)}`, ...tail].join(', ')
}

/** "June, Theo" as typed in a form. */
export const splitNames = (value: string) => value.split(',').map(name => name.trim().slice(0, 80)).filter(Boolean).slice(0, 8)
