import type { CharacterProfile, ProfileSection } from './character-profile'
import { escapeHtml } from './html'
import type { CardProfile } from '../web/components/TradingCard'

export interface SectionExtras {
  name: string
  portraitUrl: string | null
  quizzes?: Array<{ quizTitle: string | null; resultTitle: string; resultText: string; completedAt: string; sourceUrl: string | null }>
  quicklinks?: Array<{ label: string; url: string }>
  moodboard: string // ready-made markup, empty when there is nothing on the board
}

export const prose = (value: string) => value.trim() ? `<p class="profile-prose">${escapeHtml(value).replace(/\n/gu, '<br>')}</p>` : ''
export const list = (values: string[]) => values.length ? `<ul class="profile-list">${values.map(value => `<li>${escapeHtml(value)}</li>`).join('')}</ul>` : ''

function basics({ basics }: CharacterProfile): string {
  const rows = [
    ['Pronouns', basics.pronouns], ['Age', basics.age], ['Birthday', basics.birthday],
    ['Occupation', basics.occupation], ['Location', basics.location],
  ].filter(([, value]) => value.trim())
  return rows.length ? `<div class="detail-grid">${rows.map(([label, value]) => `<div class="detail-item"><span class="detail-label">${label}</span><span>${escapeHtml(value)}</span></div>`).join('')}</div>` : ''
}

function social({ social }: CharacterProfile, { name, portraitUrl }: SectionExtras): string {
  if (!(social.displayName || social.username || social.bio || social.posts.length)) return ''
  const avatar = portraitUrl ? `<img src="${escapeHtml(portraitUrl)}" alt="" style="float:right;width:56px;height:56px;margin:0 0 10px 12px;border-radius:50%;object-fit:cover;border:1px solid var(--line)">` : ''
  return `${avatar}<p class="eyebrow">Fictional ${social.format === 'photo-journal' ? 'photo journal' : social.format === 'media-shelf' ? 'media shelf' : 'short-post profile'}</p><h2>${escapeHtml(social.displayName || name)}</h2>${social.username ? `<p class="profile-handle">@${escapeHtml(social.username)}</p>` : ''}${social.bio ? `<p class="profile-prose">${escapeHtml(social.bio)}</p>` : ''}${social.followers !== null || social.following !== null ? `<p class="profile-counts">${social.followers === null ? '' : `${social.followers.toLocaleString()} followers`}${social.followers !== null && social.following !== null ? ' · ' : ''}${social.following === null ? '' : `${social.following.toLocaleString()} following`}</p>` : ''}${social.posts.length ? `<ul class="profile-feed">${social.posts.map(post => `<li>${escapeHtml(post)}</li>`).join('')}</ul>` : ''}<p class="field-help">A fictional character profile. It is not connected to a real social account.</p>`
}

function quizzes(results: NonNullable<SectionExtras['quizzes']>): string {
  return results.length
    ? `<div class="profile-quiz-list">${results.map(result => `<article><h3>${escapeHtml(result.resultTitle)}</h3>${result.quizTitle ? `<p class="detail-label">${escapeHtml(result.quizTitle)}</p>` : ''}${result.resultText ? `<p class="profile-prose">${escapeHtml(result.resultText).replace(/\n/gu, '<br>')}</p>` : ''}<time datetime="${escapeHtml(result.completedAt)}">${escapeHtml(new Date(result.completedAt).toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' }))}</time>${result.sourceUrl ? `<p><a href="${escapeHtml(result.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open quiz source</a></p>` : ''}</article>`).join('')}</div>`
    : ''
}

function quicklinks(links: NonNullable<SectionExtras['quicklinks']>): string {
  const safe = links.filter(link => { try { const url = new URL(link.url); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password } catch { return false } })
  return safe.length ? `<ul class="profile-list">${safe.map(link => `<li><a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a></li>`).join('')}</ul>` : ''
}

/** What goes inside each section, turned on or not; an empty string when there is nothing to show. Callers add the frame and title. */
export function renderSections(profile: CharacterProfile, extras: SectionExtras): Record<ProfileSection, string> {
  return {
    introduction: prose(profile.introduction.text), biography: prose(profile.biography.text), basics: basics(profile),
    personality: prose(profile.personality.summary) + list(profile.personality.traits),
    relationships: list(profile.relationships.entries), wishlist: list(profile.wishlist.entries),
    quotes: profile.quotes.entries.filter(Boolean).map(quote => `<blockquote class="profile-quote">&ldquo;${escapeHtml(quote)}&rdquo;</blockquote>`).join(''),
    songs: list(profile.songs.entries), trivia: list(profile.trivia.entries),
    social: social(profile, extras), quizzes: quizzes(extras.quizzes ?? []), quicklinks: quicklinks(extras.quicklinks ?? []),
    moodboard: extras.moodboard,
  }
}

export const cardTracks = (card: CardProfile) => (card.tracklist || []).filter(Boolean).slice(0, 10)
export const trackListHtml = (tracks: string[]) => `<ol class="track-list">${tracks.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ol>`

/** The theme song from the trading card. */
export function songCardHtml(card: CardProfile, jumpToPlaylist: boolean): string {
  const songTitle = card.song || card.artist || ''
  const songArtist = card.song && card.artist ? card.artist : ''
  return songTitle ? `<div class="hero-song-card">
  <span class="hero-song-symbol" aria-hidden="true">♫</span>
  <div class="hero-song-copy"><span class="hero-song-label">Theme song</span><strong class="hero-song-title">${escapeHtml(songTitle)}</strong>${songArtist ? `<span class="hero-song-artist">${escapeHtml(songArtist)}</span>` : ''}</div>
  <span class="hero-song-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
  ${jumpToPlaylist ? '<a class="hero-song-link" href="#playlist">Jump to playlist <span aria-hidden="true">↓</span></a>' : ''}
</div>` : ''
}
