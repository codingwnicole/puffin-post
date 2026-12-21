import { describe, expect, it } from 'vitest'
import { isModerator } from '../../src/auth/moderator'

describe('isModerator', () => {
  it('fails closed when unset or blank', () => {
    expect(isModerator('u1', undefined)).toBe(false)
    expect(isModerator('u1', '')).toBe(false)
    expect(isModerator('', '  ')).toBe(false)
  })
  it('matches only the configured ID, tolerating pasted whitespace', () => {
    expect(isModerator('u1', 'u1')).toBe(true)
    expect(isModerator('u1', ' u1\n')).toBe(true)
    expect(isModerator('u2', 'u1')).toBe(false)
    expect(isModerator('U1', 'u1')).toBe(false)
  })
  it('is idempotent: setting the same ID again grants the same access', () => {
    const once = isModerator('u1', 'u1'), twice = isModerator('u1', 'u1')
    expect(twice).toBe(once)
  })
})
