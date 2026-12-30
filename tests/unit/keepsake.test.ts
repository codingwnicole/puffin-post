import { expect, it } from 'vitest'
import { keepsakeHtml } from '../../src/shared/keepsake'

const thread = { title: 'Nora × Zohra', characterName: 'Nora' }

it("keeps the writer's words and only a link for the partner's", () => {
  const html = keepsakeHtml({ ...thread, posts: [
    { blog: 'them.tumblr.com', text: 'PARTNER WORDS', url: 'https://them.tumblr.com/post/1', mine: false },
    { blog: 'me.tumblr.com', text: 'My <b>words</b>\nsecond line', url: 'https://me.tumblr.com/post/2', mine: true },
  ] })
  expect(html).not.toContain('PARTNER WORDS')
  expect(html).toContain('https://them.tumblr.com/post/1')
  expect(html).toContain('My &lt;b&gt;words&lt;/b&gt;')
  expect(html).toContain('second line')
  expect(html).not.toMatch(/<script|src=/)
})

it("leaves out an ask's question and any link that is not http", () => {
  const html = keepsakeHtml({ ...thread, posts: [
    { blog: 'me.tumblr.com', text: 'THEIR QUESTION\nMy answer', own: 'My answer', url: 'javascript:alert(1)', mine: true },
    { blog: null, text: 'PARTNER WORDS', url: null, mine: false, gapBefore: true },
  ] })
  expect(html).toContain('My answer')
  expect(html).not.toMatch(/THEIR QUESTION|PARTNER WORDS|javascript:/)
  expect(html).toContain("Some posts here couldn't be read.")
})

it('says where a post has no words, and links to it', () => {
  const html = keepsakeHtml({ ...thread, posts: [
    { blog: 'me.tumblr.com', text: '', url: 'https://me.tumblr.com/post/3', mine: true },
    { blog: 'me.tumblr.com', text: 'THEIR QUESTION', own: '', url: 'https://me.tumblr.com/post/4', mine: true },
  ] })
  expect(html.match(/No words in this post\./g)).toHaveLength(2)
  expect(html).toContain('<a href="https://me.tumblr.com/post/3" rel="noreferrer">Open it on Tumblr.</a>')
  expect(html).not.toContain('THEIR QUESTION')
})
