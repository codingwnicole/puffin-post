// npm run load-test [people ...]   (default: 10 100 1000)
// Builds the site, starts it on this computer with a throwaway database of 1,000 made-up writers (50 threads each),
// then has 10, 100 and 1,000 of them open it at the same moment. It never touches the live site or your dev database.
// ponytail: one computer plays both the crowd and the server, so times are for comparing pages and changes, not
// what a visitor would see. Never point it at the live site: that spends the real D1 and Tumblr allowances.
import { execFileSync, spawn } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const WRITERS = 1000, THREADS = 50, PORT = 8799, SITE = `http://127.0.0.1:${PORT}`
const stages = process.argv.slice(2).map(Number)
if (!stages.length) stages.push(10, 100, WRITERS)
if (stages.some(people => !Number.isInteger(people) || people < 1 || people > WRITERS)) throw new Error(`Give whole numbers from 1 to ${WRITERS}`)

const dir = mkdtempSync(join(tmpdir(), 'rptb-load-')), secret = randomBytes(32).toString('hex')
const env = { ...process.env, WRANGLER_CONFIG: '', CI: '1' }
const node = (script, ...args) => execFileSync(process.execPath, [script, ...args], { env, stdio: ['ignore', 'ignore', 'inherit'] })
const wrangler = 'node_modules/wrangler/bin/wrangler.js'
const cookies = []
let server

function seedSql() {
  const sessions = Array.from({ length: WRITERS }, (_, i) => {
    const token = randomBytes(32).toString('hex')
    cookies.push(`__Host-threadums_session=${token}.${createHmac('sha256', secret).update(token).digest('hex')}`)
    return `('${createHash('sha256').update(token).digest('hex')}','u${i}','w${i}','2999-01-01T00:00:00.000Z')`
  })
  const n = count => `WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM n WHERE i<${count - 1})`
  const w = `i/${THREADS}`
  return [
    `INSERT INTO users (id,email,display_name,auth_identity) ${n(WRITERS)} SELECT 'u'||i,'u'||i||'@example.test','Writer '||i,'load:'||i FROM n`,
    `INSERT INTO workspaces (id,name,owner_user_id) ${n(WRITERS)} SELECT 'w'||i,'Load '||i,'u'||i FROM n`,
    `INSERT INTO memberships (workspace_id,user_id,role) ${n(WRITERS)} SELECT 'w'||i,'u'||i,'owner' FROM n`,
    `INSERT INTO characters (id,workspace_id,name) ${n(WRITERS)} SELECT 'c'||i,'w'||i,'Character '||i FROM n`,
    `INSERT INTO character_shares (id,workspace_id,character_id,slug,style,show_stats) ${n(WRITERS)} SELECT 's'||i,'w'||i,'c'||i,'load'||i,'card',1 FROM n`,
    `INSERT INTO starters (id,workspace_id,character_id,title,root_post_id,root_blog_id) ${n(WRITERS * THREADS)} SELECT 't'||i,'w'||(${w}),'c'||(${w}),'Scene '||i,'p'||i,'b.tumblr.com' FROM n`,
    `INSERT INTO reply_branches (id,workspace_id,starter_id,status,last_activity_at) ${n(WRITERS * THREADS)} SELECT 'b'||i,'w'||(${w}),'t'||i,CASE i%2 WHEN 0 THEN 'your_turn' ELSE 'their_turn' END,'2026-01-'||printf('%02d',i%28+1)||'T00:00:00.000Z' FROM n`,
    ...Array.from({ length: WRITERS / 100 }, (_, i) => `INSERT INTO sessions (id_hash,user_id,workspace_id,expires_at) VALUES ${sessions.slice(i * 100, i * 100 + 100).join(',')}`),
  ].join(';\n') + ';'
}

// What one writer's browser asks for on opening the Dashboard, plus a public character page everyone was sent.
const pages = { 'signed-in check': '/api/auth/session', dashboard: '/api/inbox', characters: '/api/characters', 'shared page': '/c/load0' }

// One page at a time, so a slow page doesn't make the others look slow.
async function stage(people) {
  const rows = {}
  let failures = 0
  for (const [name, path] of Object.entries(pages)) {
    let failed = 0
    const times = [], began = performance.now()
    await Promise.all(cookies.slice(0, people).map(async cookie => {
      try {
        const response = await fetch(SITE + path, { headers: { cookie }, signal: AbortSignal.timeout(60_000) })
        await response.arrayBuffer()
        if (!response.ok) failed++
      } catch { failed++ }
      times.push(performance.now() - began)
    }))
    times.sort((a, b) => a - b)
    const at = share => Math.round(times[Math.ceil(people * share) - 1])
    rows[name] = { 'half within (ms)': at(0.5), '95% within (ms)': at(0.95), 'requests a second': Math.round(people / times.at(-1) * 1000), failed }
    failures += failed
  }
  console.log(`\n${people} at once`)
  console.table(rows)
  return failures
}

try {
  console.log('Building and filling a throwaway database...')
  node('node_modules/vite/bin/vite.js', 'build')
  const sql = join(dir, 'seed.sql')
  writeFileSync(sql, seedSql())
  node(wrangler, 'd1', 'migrations', 'apply', 'threadums-local', '--local', '--persist-to', dir)
  node(wrangler, 'd1', 'execute', 'threadums-local', '--local', '--yes', '--persist-to', dir, '--file', sql)
  server = spawn(process.execPath, [wrangler, 'dev', '--config', 'dist/puffinpost/wrangler.json', '--local', '--port', String(PORT), '--persist-to', dir,
    '--var', `SESSION_SECRET:${secret}`, '--var', `APP_ORIGIN:${SITE}`, '--log-level', 'error', '--show-interactive-dev-session=false'], { env, stdio: ['ignore', 'ignore', 'inherit'] })
  for (let tries = 0; ; tries++) {
    if (server.exitCode !== null || tries > 120) throw new Error('The local site did not start')
    if (await fetch(`${SITE}/api/roadmap`).then(response => response.ok, () => false)) break
    await new Promise(done => setTimeout(done, 500))
  }
  let failures = 0
  for (const people of stages) failures += await stage(people)
  if (failures) process.exitCode = 1
} finally {
  if (server && server.exitCode === null) { const closed = new Promise(done => server.once('exit', done)); server.kill(); await closed }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
