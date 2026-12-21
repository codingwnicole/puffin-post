import { describe, expect, it } from 'vitest'
import { formatTag } from '../../src/web/lib/tag-format'

describe('tag format', () => {
  it('suggests tags in each style and keeps capitals only when asked', () => {
    expect(formatTag('  Wren Ash ', 'lower')).toBe('wren ash')
    expect(formatTag('Wren Ash', 'typed')).toBe('Wren Ash')
    expect(formatTag('Wren Ash', 'heart')).toBe('♡ wren ash')
    expect(formatTag('Wren Ash', 'muse')).toBe('muse: wren ash')
    expect(formatTag('   ', 'heart')).toBe('')
  })
})

