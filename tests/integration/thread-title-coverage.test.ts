import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import shapes from '../fixtures/thread-title-shapes.json'
import { trackingFixture } from './tracking-fixture'
import { TumblrSim } from './tumblr-sim'

// How far titles get without AI, over the shapes role-players' posts take. The shapes are written by hand, so the
// share that works says what the reader can do, not how often real posts look like this.
// COVERAGE_OUT=file.json npx vitest run thread-title-coverage writes the table.
type Row = { shape: string; evidence: string; method: string; confidence: string; title: string; ideas: string[]; outcome: 'right' | 'one confirmation' | 'wrong' }

it('never puts an invented name in a title, and titles or asks for every shape', async () => {
  const fixture = await trackingFixture(), sim = new TumblrSim(), rows: Row[] = []
  try {
    sim.account('a')
    globalThis.fetch = sim.fetch as typeof fetch
    await fixture.env.DB.prepare("UPDATE characters SET name='Felix' WHERE id='character-a'").run()
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const response = await fixture.request(`/api${path}`, method, body)
      if (!response.ok) throw new Error(`${path} ${response.status} ${await response.text()}`)
      return await response.json() as any
    }
    const add = (post: string, extra = {}) => call('/starters', 'POST', { characterId: 'character-a', postUrl: sim.url(post), ...extra })
    const record = async (shape: string, evidence: string, id: string, truth: string[]) => {
      const { starter, branches } = await call(`/starters/${id}`)
      const names = branches.flatMap((branch: any) => branch.partnerMuses), sources = [...new Set(branches.map((branch: any) => branch.partnerMusesSource))].join(', ')
      rows.push({ shape, evidence, method: names.length ? sources : 'blog name', confidence: starter.titleConfidence, title: starter.title, ideas: branches.flatMap((branch: any) => branch.partnerMuses.length ? [] : branch.nameIdeas),
        outcome: names.join() === truth.join() ? 'right' : names.length ? 'wrong' : 'one confirmation' })
    }
    // Each shape has its own partner blog, so none can lean on another.
    for (const [index, { shape, text, tags, truth, blog }] of shapes.entries()) {
      const thread = await add(sim.start(blog ?? `inkwell${index}`, text, tags))
      await record(shape, [text.split('\n\n')[0], ...tags.map(tag => `#${tag}`)].filter(Boolean).join(' '), thread.id, truth)
    }
    // Shapes that need more than one post or thread.
    const pair = 'who: Felix & June', one = await add(sim.start('twice', pair, ['v: college'])), two = await add(sim.start('twice', pair))
    await record('Same pair, first thread', '#v: college', one.id, ['June']); await record('Same pair, second thread', pair, two.id, ['June'])
    const group = sim.start('grouproot', 'who: Felix, June & Theo'); sim.reply('groupother', group, 'Theo waves.')
    await record('Three writers, one header', 'who: Felix, June & Theo', (await add(group, { partnerBlogIdentifier: 'grouproot.tumblr.com' })).id, ['June', 'Theo'])
    const taught = await add(sim.start('learned', 'The rain had not stopped.'))
    await call(`/branches/${taught.branch.id}`, 'PATCH', { partnerMuses: ['June'] })
    await record('Partner blog confirmed before', 'a name confirmed on another thread', (await add(sim.start('learned', 'The rain had stopped.'))).id, ['June'])
    const gone = sim.start('gone', pair), mine = sim.reply('a', gone, 'Felix answers.'); sim.delete(gone)
    await record('First post deleted, header kept in the reblog', pair, (await add(mine)).id, ['June'])
    const bare = sim.start('goner', 'The fog rolled in.'), reply = sim.reply('a', bare, 'Felix answers.'); sim.delete(bare)
    await record('First post deleted, no names anywhere', 'none', (await add(reply)).id, ['June'])
  } finally { await fixture.dispose() }

  const count = (outcome: Row['outcome']) => rows.filter(row => row.outcome === outcome).length
  if (process.env.COVERAGE_OUT) writeFileSync(process.env.COVERAGE_OUT, JSON.stringify(rows, null, 1))
  expect(rows.filter(row => row.outcome === 'wrong')).toEqual([])
  expect({ total: rows.length, right: count('right') }).toEqual({ total: 31, right: 13 })
}, 60_000)
