import { expect, it } from 'vitest'
import { groupChainTurns } from '../../src/tumblr/refresh'
import type { TumblrActivity } from '../../src/tumblr/client'

let clock = 0
const post = (blog: string, parent: string | null): TumblrActivity => ({ postId: `p${++clock}`, blogIdentifier: blog, parentBlogIdentifier: parent, timestamp: new Date(Date.UTC(2026, 0, 1, 0, clock)).toISOString() })
const statuses = (map: ReturnType<typeof groupChainTurns>) => map && Object.fromEntries([...map].map(([blog, turn]) => [blog, turn.status]))

it('is not a group when only one partner is tracked or no partner answers another', () => {
  expect(groupChainTurns(['me'], ['kit'], [post('kit', 'me'), post('mo', 'kit')], true)).toBeUndefined()
  expect(groupChainTurns(['me'], ['kit', 'mo'], [post('kit', 'me'), post('mo', 'me')], true)).toBeUndefined()
})

it('waits for every tracked partner to post since your latest post', () => {
  const chain = [post('kit', 'me'), post('mo', 'kit'), post('me', 'mo'), post('kit', 'me')]
  expect(statuses(groupChainTurns(['me'], ['kit', 'mo'], chain, true))).toEqual({ kit: 'their_turn', mo: 'their_turn' })
  const done = [...chain, post('mo', 'kit')]
  const turns = groupChainTurns(['me'], ['kit', 'mo'], done, true)
  expect(statuses(turns)).toEqual({ kit: 'their_turn', mo: 'your_turn' })
  // Every branch records the chain's latest post, so sync sees the change on all of them.
  expect(turns!.get('kit')!.activity.postId).toBe(done.at(-1)!.postId)
})

it('a group you have not answered yet is your turn once anyone has posted', () => {
  const chain = [post('mo', 'kit')]
  expect(statuses(groupChainTurns(['me'], ['kit', 'mo'], chain, false))).toEqual({ kit: 'their_turn', mo: 'your_turn' })
})

it('your own sideblog tracked as a partner counts as a partner, not as you', () => {
  const chain = [post('my-side', 'me'), post('kit', 'my-side')]
  expect(statuses(groupChainTurns(['me', 'my-side'], ['my-side', 'kit'], chain, true))).toEqual({ 'my-side': 'their_turn', kit: 'your_turn' })
})

it('posts in the same second go by post id, whatever order Tumblr lists them in', () => {
  const at = '2026-02-01T00:00:00.000Z'
  const own = { postId: '100', blogIdentifier: 'me', parentBlogIdentifier: 'mo', timestamp: '2026-01-31T00:00:00.000Z' }
  const kit = { postId: '201', blogIdentifier: 'kit', parentBlogIdentifier: 'me', timestamp: at }
  const mo = { postId: '202', blogIdentifier: 'mo', parentBlogIdentifier: 'kit', timestamp: at }
  // Notes come newest first: Mo's reply is listed before Kit's.
  expect(statuses(groupChainTurns(['me'], ['kit', 'mo'], [mo, kit, own], true))).toEqual({ kit: 'their_turn', mo: 'your_turn' })
  expect(statuses(groupChainTurns(['me'], ['kit', 'mo'], [own, kit, mo], true))).toEqual({ kit: 'their_turn', mo: 'your_turn' })
})
