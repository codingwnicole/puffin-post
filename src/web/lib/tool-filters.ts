// Filter helpers both writing tools share. No data in here, so opening one tool never loads the other's lists.
export const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ')

// Shared by both writing tools: how many matches each option of one filter would leave, given the other filters.
// Data-driven, so new data re-enables options by itself. ponytail: recounts per option on each render, fine at a few hundred records; precompute if the pools grow past ~50k.
export const optionCounts = <F,>(filters: F, key: keyof F, values: string[], count: (filters: F) => number) =>
  new Map(values.map(value => [value, count({ ...filters, [key]: value })]))

// A combination that reaches zero (only reachable via the mature box or a Kind switch) drops other filters,
// last first, until something matches. Returns the relaxed filters and the keys it cleared.
export function relax<F extends Record<string, unknown>>(filters: F, changed: keyof F, keys: (keyof F)[], count: (filters: F) => number) {
  let next = { ...filters }
  const cleared: (keyof F)[] = []
  for (const key of [...keys].reverse().filter(key => key !== changed).concat(keys.includes(changed) ? [changed] : [])) {
    if (count(next) > 0) break
    if (next[key]) { next = { ...next, [key]: '' }; cleared.push(key) }
  }
  return { filters: next, cleared }
}

export const depth = (n: number, healthy: number, deep: number) => n >= deep ? 'deep' : n >= healthy ? 'healthy' : 'thin'
