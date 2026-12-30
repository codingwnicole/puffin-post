import { expect, it } from 'vitest'
import { characterProfileSchema, emptyCharacterProfile, normalizeCharacterProfile, parsePublicCharacterProfile } from '../../src/shared/character-profile'

it('defaults all supplementary public modules to opt-in', () => {
  const profile = emptyCharacterProfile()
  expect(profile.introduction.enabled).toBe(false)
  expect(profile.quizzes.enabled).toBe(false)
  expect(profile.social.enabled).toBe(false)
  expect(profile.moodboard).toEqual({ enabled: false })
})

it('keeps public section order complete and rejects duplicate modules', () => {
  const order = ['biography', 'introduction', 'basics', 'personality', 'relationships', 'wishlist', 'quotes', 'songs', 'trivia', 'social', 'quizzes', 'quicklinks']
  expect(characterProfileSchema.parse({ sectionOrder: order }).sectionOrder).toEqual([...order, 'moodboard'])
  expect(characterProfileSchema.parse({ sectionOrder: ['moodboard', ...order] }).sectionOrder).toEqual(['moodboard', ...order])
  expect(characterProfileSchema.safeParse({ sectionOrder: [...order, 'unknown'] }).success).toBe(false)
  expect(characterProfileSchema.safeParse({ sectionOrder: [...order.slice(1), 'introduction'] }).success).toBe(false)
})

it('rejects unsafe fictional profile fields and oversized content', () => {
  expect(characterProfileSchema.safeParse({ social: { enabled: true, username: 'name<script>', accentColor: '#abcdef' } }).success).toBe(false)
  expect(characterProfileSchema.safeParse({ biography: { enabled: true, text: 'a'.repeat(6001) } }).success).toBe(false)
})

it('drops malformed or unrecognized published JSON to an empty profile', () => {
  expect(parsePublicCharacterProfile('{broken').biography.enabled).toBe(false)
  expect(parsePublicCharacterProfile(JSON.stringify({ privateNotes: 'do not publish' })).biography.enabled).toBe(false)
})

it('inherits legacy moodboard visibility only when the setting is absent', () => {
  expect(normalizeCharacterProfile({}, true).moodboard.enabled).toBe(true)
  expect(parsePublicCharacterProfile(null, true).moodboard.enabled).toBe(true)
  expect(parsePublicCharacterProfile('{}', true).moodboard.enabled).toBe(true)
  expect(parsePublicCharacterProfile('{"moodboard":{"enabled":false}}', true).moodboard.enabled).toBe(false)
})

it('keeps a profile saved before want to write in its own order, with the new list off, empty and last', () => {
  const sectionOrder = ['moodboard', 'quicklinks', 'quizzes', 'social', 'trivia', 'songs', 'quotes', 'relationships', 'personality', 'basics', 'biography', 'introduction']
  const profile = characterProfileSchema.parse({ sectionOrder })
  expect(profile.wishlist).toEqual({ enabled: false, entries: [] })
  expect(profile.sectionOrder).toEqual([...sectionOrder, 'wishlist'])
  expect(characterProfileSchema.safeParse({ wishlist: { entries: Array(20).fill('a'.repeat(300)) } }).success).toBe(true)
  expect(characterProfileSchema.safeParse({ wishlist: { entries: Array(21).fill('a') } }).success).toBe(false)
  expect(characterProfileSchema.safeParse({ wishlist: { entries: ['a'.repeat(301)] } }).success).toBe(false)
})
