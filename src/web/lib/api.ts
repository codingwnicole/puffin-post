// keepalive: the request outlives the page. Browsers refuse more than 64 KB that way, so a longer body goes as usual.
export async function api<T>(path: string, method = 'GET', body?: unknown, { keepalive = false } = {}): Promise<T> {
  return parse<T>(await send(`/api${path}`, { method, headers: { 'content-type':'application/json' },
    ...(body !== undefined ? { body:JSON.stringify(body) } : {}), keepalive: keepalive && new Blob([JSON.stringify(body)]).size < 60_000 }))
}

// Multipart uploads (icons, portraits, moodboard images, share previews). Same errors as api().
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return parse<T>(await send(`/api${path}`, { method: 'POST', body: form }))
}

// The file itself (a gif to share or to draw one frame of). Same errors as api().
export async function apiBlob(path: string): Promise<Blob> {
  const response = await send(`/api${path}`, {})
  return response.ok ? response.blob() : parse<Blob>(response)
}

async function send(url: string, init: RequestInit) {
  try { return await fetch(url, init) } catch { throw new Error("Couldn't reach RP Thread Buddy. Check your connection, then try again.") }
}

// The server's own words, unless they are a crash, a proxy's HTML page or a validator's shorthand.
function errorText(status: number, message: string): string {
  if (message.startsWith('Invalid request body')) return "One of the fields isn't in the right format. Check them, then try again."
  if (message && message !== 'Request failed' && !message.startsWith('<') && !/^\d{3} /.test(message)) return message
  if (status >= 500) return "Something went wrong on our side. Wait a minute, then try again. If it keeps happening, tell us in Help & feedback."
  return "That didn't work. Reload the page, then try again."
}

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const text = await response.text()
    // Only an expired session means "signed out"; other 401s (wrong password) carry their own message.
    if (response.status === 401 && (!text.trim() || text.trim() === 'Sign in required')) throw new Error("You've been signed out. Your text is kept; sign in again.")
    let error: { error?: string; code?: string } | null = null
    try { error = JSON.parse(text) as { error?: string; code?: string } } catch { /* Some platform errors are plain text. */ }
    const thrown = new Error(errorText(response.status, error?.error ?? (error ? '' : text.trim())))
    if (error?.code) (thrown as Error & { code?: string }).code = error.code
    throw thrown
  }
  // DELETE endpoints return 204; decoding an empty body made success look like failure.
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

// Stale-while-revalidate for page-load GETs: pages seed their first render from
// peekCache(path) (instant, possibly stale), then staleGet(path) always hits the
// network and records the fresh value. A failed refresh throws, so the page keeps
// its current content and shows the error instead of blanking. Cache keys include
// the query string: a ?limit=/?cursor= page must never serve another page's rows.
const getCache = new Map<string, unknown>()
export function peekCache<T>(path: string, params?: URLSearchParams): T | undefined {
  const key = params && params.size ? `${path}?${params}` : path
  return getCache.get(key) as T | undefined
}
export async function staleGet<T>(path: string): Promise<T> {
  const value = await api<T>(path)
  getCache.set(path, value)
  return value
}
// Sign-out and user switches must not leak one account's data into the next.
export function clearApiCache() { getCache.clear(); try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k && k.startsWith('puffin-draft:')) sessionStorage.removeItem(k) } } catch { /* no storage: nothing to clear */ } }

// ---- item 7a: unsent-text safety net -------------------------------------
// Long text fields (draft editor, premise, planner notes) mirror their value
// into sessionStorage on every change and restore it after a failed save or a
// reload. Clear on successful save so the server copy wins.
const DRAFT_PREFIX = 'puffin-draft:'
/** Saving removes a draft's local copy, so any still here holds words that exist nowhere else. */
export const hasLocalDrafts = () => { try { return Object.keys(sessionStorage).some(key => key.startsWith(DRAFT_PREFIX)) } catch { return false } }
export function saveDraftLocal(key: string, text: string) { try { sessionStorage.setItem(DRAFT_PREFIX + key, text) } catch { /* quota or private mode: text stays in the field either way */ } }
export function restoreDraftLocal(key: string): string | null { try { return sessionStorage.getItem(DRAFT_PREFIX + key) } catch { return null } }
export function clearDraftLocal(key: string) { try { sessionStorage.removeItem(DRAFT_PREFIX + key) } catch { /* ignore */ } }
// The same for forms with many fields, and for state objects.
export function restoreDraftJson<T>(key: string): T | null { try { return JSON.parse(restoreDraftLocal(key) ?? 'null') as T | null } catch { return null } }
export function saveFormDraft(key: string, form: HTMLFormElement) { saveDraftLocal(key, JSON.stringify(Object.fromEntries(new FormData(form)))) }

// Safe prefetch: warm the destination's main D1-backed GET on hover/focus so the
// page seeds from cache. Only list-style, never-Tumblr GETs are eligible — starter
// detail and Tumblr activity touch the Tumblr client, and refresh routes are off-limits.
const PREFETCHABLE: Record<string, string> = { characters: '/characters', planner: '/character-planner', 'parking-lot': '/reply-drafts', tools: '/starters/options', settings: '/settings', support: '/support', dashboard: '/inbox' }
const prefetchedAt = new Map<string, number>()
export function prefetch(path: string) {
  const key = path, now = Date.now()
  if (now - (prefetchedAt.get(key) ?? 0) < 30_000) return
  prefetchedAt.set(key, now)
  staleGet(path).catch(() => undefined) // best-effort; pages load their own copy
}
export function prefetchNav(page: string) { const target = PREFETCHABLE[page]; if (target) prefetch(target) }

export interface TrackingOptions { characters: { id:string; name:string }[]; partners: { id:string; name:string }[]; groups?:{id:string;name:string}[]; titleJoiner?:string }

// Fired on window after a note is parked from outside the Notebook page, so an open page reloads its list.
export const PARKING_LOT_CHANGED = 'rptb:parking-lot-changed'
