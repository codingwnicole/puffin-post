// Turning posts into a summary: prompt, chunking, and refusing output that can't be trusted.
import { describe, expect, it } from 'vitest'
import threads from '../fixtures/summary-threads.json'
import type { ChainPost } from '../../src/tumblr/client'
import { chunkPosts, estimateNeurons, parseSummary, SummaryRejectedError, writeStep } from '../../src/summaries/write'

const posts = (list: (string | null)[][]): ChainPost[] => list.map(([blog, text], index) => ({ postId: String(index + 1), blog: blog && `${blog}.tumblr.com`, text: text! }))
const good = { card: 'Teodor asked Maren for a bandage.', story: 'Maren saw the lamp come on. Teodor had lit it after hurting his leg.', now: 'Teodor asked for a bandage.', open: ['Where did the key come from?'] }
/** Stands in for env.AI, and records what it was sent. */
const fakeAi = (reply: unknown) => {
  const seen: { model: string; input: any; options: any }[] = []
  return { seen, run: async (model: string, input: unknown, options?: unknown) => { seen.push({ model, input, options }); return { choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }], usage: { prompt_tokens: 1000, completion_tokens: 200 } } } }
}

describe('writeStep', () => {
  it('sends every post with its blog, marks what is missing, and never names a deleted blog', async () => {
    const ai = fakeAi({ ...good, card: 'Halloran asked Wren who took the key.', story: 'Wren was told to burn the archive.', now: 'Halloran asked who did it.' })
    const list = posts(threads.gap.posts)
    list[2].gapBefore = true
    await writeStep(ai, '', list, 0)
    const user = ai.seen[0].input.messages[1].content as string
    expect(user).toContain('[Post 1 by cinder-vow]')
    expect(user).toContain('[Post 2 by a blog that no longer exists]')
    expect(user.indexOf('Some posts here are missing')).toBeGreaterThan(user.indexOf('burned'))
    expect(user.indexOf('Some posts here are missing')).toBeLessThan(user.indexOf('Halloran had stopped bleeding'))
  })
  it('sends the previous summary and only the new post for an update', async () => {
    const ai = fakeAi({ ...good, card: 'Dario offered Ines double.', story: 'Ines rode to the chapel.', now: 'Dario offered to double it.' })
    await writeStep(ai, 'Ines and Corin chased Dario.', posts([threads.delta]), 22)
    const user = ai.seen[0].input.messages[1].content as string
    expect(user).toContain('Ines and Corin chased Dario.')
    expect(user).toContain('[Post 23 by foxglove-court]')
    expect(user).not.toContain('Marchetti wedding')
  })
  it('tells Cloudflare not to log or cache the text, as the disclosure promises', async () => {
    const ai = fakeAi(good)
    await writeStep(ai, '', posts(threads.short), 0)
    expect(ai.seen[0].options.gateway).toMatchObject({ collectLog: false, skipCache: true })
  })
  it('returns the card, the full text and the neurons the call cost', async () => {
    const result = await writeStep(fakeAi(good), '', posts(threads.short), 0)
    expect(result.card).toBe('Teodor asked Maren for a bandage.')
    expect(result.body).toBe('Maren saw the lamp come on. Teodor had lit it after hurting his leg.\n\nNow: Teodor asked for a bandage.\n\nStill open:\n- Where did the key come from?')
    expect(result.neurons).toBe(Math.ceil((1000 * 9091 + 200 * 27273) / 1e6))
  })
})

describe('a refused answer', () => {
  const twice = (first: string, second: string) => { let calls = 0; return { count: () => calls, run: async () => ({ choices: [{ message: { content: calls++ ? second : first } }] }) } }
  it('is asked for once more', async () => {
    const ai = twice('no', JSON.stringify(good))
    expect((await writeStep(ai, '', posts(threads.short), 0)).card).toBe(good.card)
    expect(ai.count()).toBe(2)
  })
  it('is given up on after the second', async () => {
    const ai = twice('no', 'still no')
    await expect(writeStep(ai, '', posts(threads.short), 0)).rejects.toThrow(SummaryRejectedError)
    expect(ai.count()).toBe(2)
  })
})

describe('parseSummary', () => {
  const source = threads.short.map(post => post[1]).join('\n')
  it('accepts JSON wrapped in prose or a code fence', () => {
    expect(parseSummary('```json\n' + JSON.stringify(good) + '\n```', source).card).toBe(good.card)
  })
  it.each([
    ['not JSON', 'I cannot help with that.'],
    ['an empty card', JSON.stringify({ ...good, card: ' ' })],
    ['a missing story', JSON.stringify({ card: good.card })],
    ['a name the posts never use', JSON.stringify({ ...good, story: 'Maren rowed out with Isolde.' })],
    ['a surname given to the wrong person', JSON.stringify({ ...good, story: 'Teodor Maren lit the lamp.' })],
    ['a line copied from the posts', JSON.stringify({ ...good, story: "Teodor had meant to be gone before anyone noticed. That was before the stairs gave way under his left boot." })],
  ])('refuses %s', (_label, text) => { expect(() => parseSummary(text, source)).toThrow(SummaryRejectedError) })
  it('lets an ordinary word start a sentence, and a name keep its possessive', () => {
    expect(parseSummary(JSON.stringify({ ...good, story: "Somebody lit the lamp. Afterwards Teodor's leg was hurt." }), source).body).toContain('Afterwards')
  })
  it('drops blank questions and keeps at most four', () => {
    const body = parseSummary(JSON.stringify({ ...good, open: ['', 'a?', 'b?', 'c?', 'd?', 'e?'] }), source).body
    expect(body.match(/^- /gm)).toHaveLength(4)
  })
})

describe('chunkPosts', () => {
  it('keeps short threads whole and splits long ones without losing or reordering a post', () => {
    expect(chunkPosts(posts(threads.long))).toHaveLength(1)
    const big = Array.from({ length: 30 }, (_, index) => ({ postId: String(index), blog: 'a.tumblr.com', text: 'x'.repeat(2000) }))
    const chunks = chunkPosts(big)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.flat().map(post => post.postId)).toEqual(big.map(post => post.postId))
  })
  it('estimates more for more text', () => { expect(estimateNeurons('x'.repeat(40_000))).toBeGreaterThan(estimateNeurons('x')) })
})
