import type { Away } from '../../routes/away'

export type { Away }
const DAY = 86_400_000

export const tripOf = (row: { awaySince?: string | null; awayUntil?: string | null }): Away | null =>
  row.awaySince && row.awayUntil ? { since: row.awaySince, until: row.awayUntil } : null
export const isAway = (away: Away | null | undefined, now = Date.now()) => Boolean(away && Date.parse(away.until) > now)
export const backDay = (away: Away) => new Date(away.until).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })

/** Whole days waited, leaving out any spent away. */
export function waitingDays(iso: string | null | undefined, away: Away | null, now = Date.now()) {
  const start = iso ? Date.parse(iso) : NaN
  if (Number.isNaN(start)) return null
  const gone = away ? Math.max(0, Math.min(now, Date.parse(away.until)) - Math.max(start, Date.parse(away.since))) : 0
  return Math.max(0, Math.floor((now - start - gone) / DAY))
}

/** In the week after coming back: three owed threads, the longest waiting first, then three more each day. */
export function easeBack<T extends { lastActivityAt: string | null; createdAt: string }>(owed: T[], away: Away | null, now = Date.now()): { shown: T[]; held: number } {
  // A trip ended within the hour was a mistake, not a trip.
  const day = away && Date.parse(away.until) - Date.parse(away.since) >= 3_600_000 ? Math.floor((now - Date.parse(away.until)) / DAY) : -1
  if (day < 0 || day >= 7) return { shown: owed, held: 0 }
  // ponytail: sees only the loaded page (100 threads), so bigger accounts ease back that page; move to /inbox if that bites.
  const since = (row: T) => Date.parse(row.lastActivityAt ?? row.createdAt)
  const shown = [...owed].sort((a, b) => since(a) - since(b)).slice(0, 3 * (day + 1))
  return { shown, held: owed.length - shown.length }
}
