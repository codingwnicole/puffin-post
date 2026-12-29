import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'

const APP = 'http://localhost:5173'

function sessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET
  const line = readFileSync(resolve(process.cwd(), '.dev.vars'), 'utf8').split(/\r?\n/).find(value => value.startsWith('SESSION_SECRET='))
  const value = line?.slice('SESSION_SECRET='.length).trim()
  if (!value) throw new Error('E2E local setup needs SESSION_SECRET in .dev.vars')
  return value
}

function sqlString(value: string): string { return `'${value.replaceAll("'", "''")}'` }

type Seed = { email: string; userId: string; workspaceId: string; cookie: string }

// Seeding runs wrangler, a second process on the local SQLite file, and the app's own writes fail with
// SQLITE_BUSY while it holds the lock. So every user is made before the first test (global-setup.ts),
// and a worker claims a batch by renaming its file, which only one worker can do.
const BATCH = 25, BATCHES = 24
const seedDir = () => resolve(process.cwd(), 'node_modules/.cache/e2e-users')
const spare: Seed[] = []

export async function seedUsers() {
  const batches = Array.from({ length: BATCHES }, () => Array.from({ length: BATCH }, () => newSeed()))
  await runSeed(batches.flat().map(item => item.sql).join(';'))
  rmSync(seedDir(), { recursive: true, force: true })
  mkdirSync(seedDir(), { recursive: true })
  batches.forEach((batch, n) => writeFileSync(resolve(seedDir(), `${n}.json`), JSON.stringify(batch.map(item => item.seed))))
}

function claimBatch(): Seed[] {
  for (const name of readdirSync(seedDir()).filter(file => file.endsWith('.json'))) {
    const from = resolve(seedDir(), name), mine = `${from}.taken`
    try { renameSync(from, mine) } catch { continue } // another worker got it first
    return JSON.parse(readFileSync(mine, 'utf8')) as Seed[]
  }
  throw new Error('Out of E2E users. Raise BATCHES in auth-fixture.ts.')
}

function newSeed(): { seed: Seed; sql: string } {
  const email = `e2e-${randomUUID()}@example.test`, userId = randomUUID(), workspaceId = randomUUID(), token = randomBytes(32).toString('hex')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const signature = createHmac('sha256', sessionSecret()).update(token).digest('hex')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString()
  const sql = [
    `INSERT INTO users (id,email,display_name,auth_identity) VALUES (${sqlString(userId)},${sqlString(email)},${sqlString(email.split('@')[0])},${sqlString(`email:${email}`)})`,
    `INSERT INTO workspaces (id,name,owner_user_id) VALUES (${sqlString(workspaceId)},${sqlString('E2E workspace')},${sqlString(userId)})`,
    `INSERT INTO memberships (workspace_id,user_id,role) VALUES (${sqlString(workspaceId)},${sqlString(userId)},'owner')`,
    `INSERT INTO sessions (id_hash,user_id,workspace_id,expires_at) VALUES (${sqlString(tokenHash)},${sqlString(userId)},${sqlString(workspaceId)},${sqlString(expiresAt)})`,
  ].join(';')
  return { seed: { email, userId, workspaceId, cookie: `${token}.${signature}` }, sql }
}

async function runSeed(sql: string) {
  // Run wrangler's own script with this Node, never through a shell: cmd.exe split an unquoted
  // wrangler.cmd path at the first space (a checkout under "D:\0. git projects\..." failed every seed).
  const wrangler = resolve(process.cwd(), 'node_modules', 'wrangler', 'bin', 'wrangler.js')
  // SQL goes in a file, so no quoting of it on any platform.
  // The dev server has the same SQLite file open, so a locked database is retried.
  mkdirSync(resolve(process.cwd(), 'test-results'), { recursive: true })
  const sqlFile = `test-results/seed-${randomUUID()}.sql`
  writeFileSync(resolve(process.cwd(), sqlFile), sql + ';')
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'threadums-local', '--local', '--yes', '--file', sqlFile], { cwd: process.cwd(), stdio: 'pipe' })
        break
      } catch (error) {
        if (attempt >= 4) throw new Error(`E2E user seed failed: ${String((error as { stderr?: Buffer }).stderr ?? error)}`)
        await new Promise(done => setTimeout(done, 500 * attempt))
      }
    }
  } finally { rmSync(resolve(process.cwd(), sqlFile), { force: true }) }
}

export async function createSignedInUser(page: Page, options: { password?: string; skipPasswordSetup?: boolean } = {}) {
  const password = options.password ?? 'correct horse battery'
  if (!spare.length) spare.push(...claimBatch())
  const { email, userId, workspaceId, cookie } = spare.pop()!
  // Current Chromium rejects a Secure cookie set against an http:// URL; localhost still sends it over http.
  await page.context().addCookies([{ name: '__Host-threadums_session', value: cookie, url: APP.replace('http:', 'https:'), secure: true, httpOnly: true, sameSite: 'Lax' }])
  if (!options.skipPasswordSetup) {
    const passwordResponse = await page.request.post(`${APP}/api/auth/password`, { data: { password }, headers: { origin: APP } })
    if (passwordResponse.status() !== 204) throw new Error(`E2E user setup could not set a password (${passwordResponse.status()})`)
  }
  return { email, password, userId, workspaceId }
}
