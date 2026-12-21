import { describe, expect, it } from 'vitest'
import { CHARACTER_COLORS, suggestColor } from '../../src/web/lib/character-colors'

describe('character colours', () => {
  it('suggests the first colour the user has not used, case-insensitively, and wraps when all are taken', () => {
    expect(suggestColor([])).toBe(CHARACTER_COLORS[0][0])
    expect(suggestColor([null, CHARACTER_COLORS[0][0].toLowerCase()])).toBe(CHARACTER_COLORS[1][0])
    expect(CHARACTER_COLORS.map(([hex]) => hex)).toContain(suggestColor(CHARACTER_COLORS.map(([hex]) => hex)))
  })
})
