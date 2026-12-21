import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Env } from '../worker'
import { requireWorkspace, hashToken, randomToken } from '../auth/sessions'
import { createOauthState, decryptToken, encryptToken, oauthAuthorizationHeader } from '../tumblr/oauth'
import { blogMetadata, createTumblrClient } from '../tumblr/client'
import { canonicalBlogIdentifier } from '../tumblr/normalize'
import { checkRateLimit } from '../auth/rate-limits'

const REQUEST_TOKEN_URL = 'https://www.tumblr.com/oauth/request_token'
const ACCESS_TOKEN_URL = 'https://www.tumblr.com/oauth/access_token'
const AUTHORIZE_URL = 'https://www.tumblr.com/oauth/authorize'
const FETCH_TIMEOUT_MS = 15_000
const parseForm = (text: string) => Object.fromEntries(new URLSearchParams(text))

export function tumblrRoutes() {
  const app = new Hono<{ Bindings: Env }>()
  // Both routes are browser navigations, not fetches: a JSON error here is a dead-end page.
  // Send the writer back to Connections, which says what went wrong and how to retry.
  app.onError((error, c) => {
    const status = error instanceof HTTPException ? error.status : 500
    console.warn('Tumblr connection failed', { path: c.req.path, status, reason: error instanceof HTTPException ? error.message : error.name })
    return c.redirect(`/#connections?tumblr_error=${status}`)
  })
  app.get('/connect', async c => {
    const scope = await requireWorkspace(c)
    const requestLimit = await checkRateLimit(scope.db, `tumblr_oauth_connect:${scope.workspaceId}`, 5, 60_000)
    if (!requestLimit.allowed) throw new HTTPException(429, { message: 'Too many Tumblr connection attempts' })
    const state = await createOauthState()
    // OAuth 1 providers return the registered callback unchanged, so state lives in
    // the signed callback itself rather than an OAuth 2-only authorization parameter.
    const callback = `${c.env.APP_ORIGIN}/api/tumblr/callback?state=${encodeURIComponent(state.value)}`
    const response = await fetch(REQUEST_TOKEN_URL, { method:'POST', redirect:'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Authorization: await oauthAuthorizationHeader('POST', REQUEST_TOKEN_URL, c.env.TUMBLR_CONSUMER_KEY, c.env.TUMBLR_CONSUMER_SECRET, '', '', { oauth_callback: callback }) } })
    const body = await response.text()
    // Tumblr's refusal says why (e.g. oauth_problem=...). It holds no secrets of ours, so log it for the Worker logs.
    if (!response.ok) { console.warn('Tumblr refused the request token', { status: response.status, location: response.headers.get('location'), body: body.slice(0, 300) }); throw new HTTPException(502, { message:'Tumblr connection unavailable' }) }
    const token = parseForm(body)
    if (!token.oauth_token || !token.oauth_token_secret) throw new HTTPException(502, { message:'Tumblr connection unavailable' })
    await c.env.DB.prepare('INSERT INTO tumblr_oauth_states (state_hash,workspace_id,request_token_encrypted,request_secret_encrypted,expires_at) VALUES (?,?,?,?,?)')
      .bind(state.hash, scope.workspaceId, await encryptToken(token.oauth_token, c.env.TOKEN_ENCRYPTION_KEY), await encryptToken(token.oauth_token_secret, c.env.TOKEN_ENCRYPTION_KEY), new Date(Date.now() + 10 * 60_000).toISOString()).run()
    return c.redirect(`${AUTHORIZE_URL}?oauth_token=${encodeURIComponent(token.oauth_token)}`)
  })
  app.get('/callback', async c => {
    const state = c.req.query('state') ?? '', token = c.req.query('oauth_token') ?? '', verifier = c.req.query('oauth_verifier') ?? ''
    if (!/^[a-f0-9]{64}$/.test(state) || !token || !verifier) throw new HTTPException(400, { message:'Invalid Tumblr connection' })
    const hash = await hashToken(state)
    const row = await c.env.DB.prepare('SELECT * FROM tumblr_oauth_states WHERE state_hash=? AND consumed_at IS NULL AND expires_at>?').bind(hash, new Date().toISOString()).first<{ workspace_id:string; request_token_encrypted:string; request_secret_encrypted:string }>()
    if (!row) throw new HTTPException(400, { message:'Invalid Tumblr connection' })
    // The browser finishing the connection must be signed in to the workspace that started it,
    // so a stranger's Allow link can never attach their Tumblr account to someone else's space.
    if ((await requireWorkspace(c)).workspaceId !== row.workspace_id) throw new HTTPException(403, { message:'Sign in to the RP Thread Buddy account that started this connection.' })
    // Consume before exchanging so a second callback cannot redeem the same state.
    const claimed = await c.env.DB.prepare('UPDATE tumblr_oauth_states SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL').bind(new Date().toISOString(), hash).run()
    if (!claimed.meta.changes) throw new HTTPException(400, { message:'Invalid Tumblr connection' })
    const requestToken = await decryptToken(row.request_token_encrypted, c.env.TOKEN_ENCRYPTION_KEY)
    if (token !== requestToken) throw new HTTPException(400, { message:'Invalid Tumblr connection' })
    const requestSecret = await decryptToken(row.request_secret_encrypted, c.env.TOKEN_ENCRYPTION_KEY)
    const response = await fetch(ACCESS_TOKEN_URL, { method:'POST', redirect:'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Authorization: await oauthAuthorizationHeader('POST', ACCESS_TOKEN_URL, c.env.TUMBLR_CONSUMER_KEY, c.env.TUMBLR_CONSUMER_SECRET, token, requestSecret, { oauth_verifier: verifier }) } })
    if (!response.ok) throw new HTTPException(502, { message:'Tumblr connection unavailable' })
    const access = parseForm(await response.text())
    if (!access.oauth_token || !access.oauth_token_secret) throw new HTTPException(502, { message:'Tumblr connection unavailable' })
    const client = createTumblrClient({ consumerKey:c.env.TUMBLR_CONSUMER_KEY, consumerSecret:c.env.TUMBLR_CONSUMER_SECRET, token:access.oauth_token, tokenSecret:access.oauth_token_secret })
    const blogs = await client.getBlogs()
    const connectionId = randomToken()
    // Reconnecting: blog assignments left on a disconnected connection move to this one, but only for
    // blogs this Tumblr account actually has (another account's blogs stay put). Emptied old rows go.
    const owned = JSON.stringify(blogs.map(blog => canonicalBlogIdentifier(blog.identifier)))
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO tumblr_connections (id,workspace_id,token_encrypted,token_secret_encrypted,account_metadata_json) VALUES (?,?,?,?,?)')
        .bind(connectionId, row.workspace_id, await encryptToken(access.oauth_token, c.env.TOKEN_ENCRYPTION_KEY), await encryptToken(access.oauth_token_secret, c.env.TOKEN_ENCRYPTION_KEY), JSON.stringify(blogMetadata(blogs))),
      c.env.DB.prepare("UPDATE character_blogs SET tumblr_connection_id=? WHERE workspace_id=? AND blog_identifier IN (SELECT value FROM json_each(?)) AND tumblr_connection_id IN (SELECT id FROM tumblr_connections WHERE workspace_id=? AND status='disconnected')")
        .bind(connectionId, row.workspace_id, owned, row.workspace_id),
      c.env.DB.prepare("DELETE FROM tumblr_connections WHERE workspace_id=? AND status='disconnected' AND id NOT IN (SELECT tumblr_connection_id FROM character_blogs WHERE workspace_id=?)")
        .bind(row.workspace_id, row.workspace_id),
    ])
    return c.redirect('/#connections?connected=1')
  })
  return app
}
