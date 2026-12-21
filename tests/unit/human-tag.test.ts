import { describe, expect, it } from 'vitest'
import { humanTag } from '../../src/web/lib/tumblr-links'

describe('humanTag', () => {
  it.each([['%E2%99%A1+wren', '♡ wren'], ['https://www.tumblr.com/tagged/wren%20marlowe', 'wren marlowe'], ['https://emerald0ceans.tumblr.com/tagged/%E2%99%A1+wren', '♡ wren'], ['#Wren Marlowe', 'Wren Marlowe'], ['100%', '100%'], ['  ♡ wren ', '♡ wren']])('%s → %s', (raw, shown) => expect(humanTag(raw)).toBe(shown))
})

it('stores and matches a pasted tag page link as the bare tag', async () => {
  const { normalizeTumblrTag } = await import('../../src/tumblr/normalize')
  expect(normalizeTumblrTag('https://emerald0ceans.tumblr.com/tagged/Wren%20Marlowe')).toBe('wren marlowe')
  expect(normalizeTumblrTag('#Wren')).toBe('wren')
})
