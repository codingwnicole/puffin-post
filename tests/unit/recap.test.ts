import { expect, it } from 'vitest'
import { buildRecap, ending, opening } from '../../src/summaries/recap'

const post = (blog: string | null, text: string, gapBefore = false) => ({ postId: '1', blog, text, ...(gapBefore ? { gapBefore } : {}) })
const recap = (...posts: ReturnType<typeof post>[]) => buildRecap({ posts, continues: false, gaps: posts.some(each => 'gapBefore' in each) })

it('cuts long quotes at a word and marks the cut', () => {
  const long = 'word '.repeat(200)
  expect(opening(long)).toMatch(/^word .* word…$/)
  expect(ending(long)).toMatch(/^…word .* word$/)
  expect(ending('one\n\ntwo\n \nthree')).toBe('two\nthree')
})
it('keeps each writer’s newest post, oldest writer first, at most four', () => {
  const { latest, posts } = recap(post('a', 'start'), ...['a', 'b', 'c', 'd', 'e', 'b'].map((blog, index) => post(blog, `${blog}${index}`)))
  expect(latest.map(each => each.text)).toEqual(['c2', 'd3', 'e4', 'b5'])
  expect(posts).toBe(7)
})
it('never passes a later post off as the opening, and copes with one post, none and a deleted blog', () => {
  expect(recap(post('a', 'middle', true), post(null, 'end'))).toMatchObject({ gaps: true, opening: null, latest: [{ blog: null, text: 'end' }] })
  expect(recap(post('a', 'only'))).toMatchObject({ posts: 1, opening: { text: 'only' }, latest: [] })
  expect(recap()).toEqual({ posts: 0, gaps: false, opening: null, latest: [] })
})
