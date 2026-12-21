import { describe, expect, it } from 'vitest'
import { humanTag } from '../../src/web/lib/tumblr-links'

describe('humanTag', () => {
  it.each([['%E2%99%A1+wren', '♡ wren'], ['#Wren Marlowe', 'Wren Marlowe'], ['100%', '100%'], ['  ♡ wren ', '♡ wren']])('%s → %s', (raw, shown) => expect(humanTag(raw)).toBe(shown))
})
