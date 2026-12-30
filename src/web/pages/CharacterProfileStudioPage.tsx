import { confirmAction } from '../lib/confirm'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { draftSettled } from '../lib/reply-draft'
import { changedParts, pickParts, same, weigh } from '../lib/site-edit'
import { api, clearDraftLocal, restoreDraftJson, saveDraftLocal } from '../lib/api'
import { characterProfileSchema, emptyCharacterProfile, normalizeCharacterProfile, PROFILE_SECTION_LABELS, PROFILE_SECTION_ORDER, type CharacterProfile, type ProfileSection } from '../../shared/character-profile'
import ProfileSectionForm, { type SectionData } from '../components/ProfileSectionForms'

type StudioData = { character: { id: string; name: string; card: { nickname?: string } | null }; draft: unknown; share: { slug: string; url: string; publishedAt: string | null; showMoodboard: number } | null } & SectionData

type MoodboardItem = { id: string; kind: 'image' | 'pin'; pinId: string | null }

const TOGGLES: Record<ProfileSection, string> = { introduction: 'Show introduction', biography: 'Show biography', basics: 'Show details', personality: 'Show personality', relationships: 'Show relationships', wishlist: 'Show want to write', quotes: 'Show quotes', songs: 'Show theme songs', trivia: 'Show trivia', social: 'Show fictional profile', quizzes: 'Show public quiz results', quicklinks: 'Show my character quicklinks', moodboard: 'Show moodboard' }
/** Unsaved parts kept in this tab, and what those parts were before. */
type Kept = { parts: Partial<CharacterProfile>; was: Partial<CharacterProfile> }
const partNames = (parts: string[]) => parts.map(part => `“${PROFILE_SECTION_LABELS[part as ProfileSection] ?? 'Section order'}”`).join(' and ')
const lineText = (values: string[]) => values.join('\n')

export default function CharacterProfileStudioPage({ id }: { id: string }) {
  const [data, setData] = useState<StudioData | null>(null)
  const [profile, setProfile] = useState<CharacterProfile>(() => emptyCharacterProfile())
  // The last version the server has. Anything different is mirrored in this tab, so a failed save or leaving loses nothing.
  const [saved, setSaved] = useState<string | null>(null)
  // What restored words started from. It can be older than `saved`, and then saving asks before replacing anything newer.
  const [origin, setOrigin] = useState<Partial<CharacterProfile>>({})
  const draftKey = `profile:${id}`, dirty = saved !== null && JSON.stringify(profile) !== saved
  useEffect(() => {
    if (saved === null) return
    if (!dirty) { clearDraftLocal(draftKey); return }
    const base = JSON.parse(saved) as CharacterProfile, parts = changedParts(profile, base) // only what was changed here
    saveDraftLocal(draftKey, JSON.stringify({ parts: pickParts(profile, parts), was: pickParts({ ...base, ...origin }, parts) } satisfies Kept))
  }, [draftKey, dirty, profile, saved, origin])
  const [moodboardItems, setMoodboardItems] = useState<MoodboardItem[] | null>(null)
  const [moodboardError, setMoodboardError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function reload() {
    setData(await api<StudioData>(`/character-profiles/${id}`))
  }
  useEffect(() => {
    let active = true
    void draftSettled(`site:${id}`).then(() => api<StudioData>(`/character-profiles/${id}`)).then(result => {
      if (!active) return
      const stored = normalizeCharacterProfile(result.draft ?? {}, Boolean(result.share?.showMoodboard)), local = restoreDraftJson<Kept | Partial<CharacterProfile>>(`profile:${id}`)
      const kept: Kept | null = !local ? null : 'parts' in local ? local : { parts: local as Partial<CharacterProfile>, was: {} } // was: {} for words kept before this was recorded
      setSaved(JSON.stringify(stored)); setProfile({ ...stored, ...kept?.parts }); setOrigin(kept?.was ?? {})
      const newer = (Object.keys(kept?.was ?? {}) as Array<keyof CharacterProfile>).filter(part => !same(kept!.was[part], stored[part]) && !same(kept!.parts[part], stored[part]))
      if (kept) setMessage(`Your unsaved changes are back. ${newer.length ? `${partNames(newer)} ${newer.length > 1 ? 'have' : 'has'} changed somewhere else since, so you’ll be asked before anything is replaced. ` : ''}Save the page to keep them.`)
      setData(result)
    }).catch(problem => { if (active) setError((problem as Error).message) })
    void api<MoodboardItem[]>(`/characters/${id}/moodboard`).then(items => {
      if (active) setMoodboardItems(items)
    }).catch(problem => { if (active) setMoodboardError((problem as Error).message) })
    return () => { active = false }
  }, [id])

  const title = data?.character.card?.nickname?.trim() || data?.character.name || 'Character profile'
  const setModule = <K extends keyof CharacterProfile>(key: K, value: CharacterProfile[K]) => setProfile(current => ({ ...current, [key]: value }))
  const previewSections = useMemo(() => {
    const sections: Array<[string, ReactNode]> = []
    if (profile.introduction.enabled && profile.introduction.text.trim()) sections.push(['Introduction', profile.introduction.text])
    if (profile.biography.enabled && profile.biography.text.trim()) sections.push(['Biography', profile.biography.text])
    if (profile.basics.enabled) sections.push([PROFILE_SECTION_LABELS.basics, [profile.basics.pronouns, profile.basics.age, profile.basics.birthday, profile.basics.occupation, profile.basics.location].filter(Boolean).join(' · ')])
    if (profile.personality.enabled) sections.push([PROFILE_SECTION_LABELS.personality, [profile.personality.summary, ...profile.personality.traits].filter(Boolean).join('\n')])
    if (profile.relationships.enabled && profile.relationships.entries.length) sections.push(['Relationships', lineText(profile.relationships.entries)])
    if (profile.wishlist.enabled && profile.wishlist.entries.length) sections.push(['Want to write', lineText(profile.wishlist.entries)])
    if (profile.quotes.enabled && profile.quotes.entries.length) sections.push(['Quotes', lineText(profile.quotes.entries)])
    if (profile.songs.enabled && profile.songs.entries.length) sections.push(['Theme songs', lineText(profile.songs.entries)])
    if (profile.trivia.enabled && profile.trivia.entries.length) sections.push(['Trivia & headcanons', lineText(profile.trivia.entries)])
    if (profile.social.enabled && (profile.social.bio || profile.social.posts.length)) sections.push([PROFILE_SECTION_LABELS.social, [profile.social.bio, ...profile.social.posts].filter(Boolean).join('\n')])
    if (profile.quizzes.enabled && data?.quizResults.some(item => item.visibility === 'public')) sections.push(['Quizzes & results', data.quizResults.filter(item => item.visibility === 'public').map(item => item.resultTitle).join('\n')])
    if (profile.quicklinks.enabled && data?.quicklinks.length) sections.push([PROFILE_SECTION_LABELS.quicklinks, data.quicklinks.map(item => item.label).join(' · ')])
    if (profile.moodboard.enabled && moodboardItems?.length) {
      sections.push([PROFILE_SECTION_LABELS.moodboard, <ul className="rd-studio-moodboard" aria-label="Moodboard items">
        {moodboardItems.map((item, index) => <li key={item.id}>
          {item.kind === 'pin'
            ? <iframe src={`https://assets.pinterest.com/ext/embed.html?id=${item.pinId}`} title={`Pinterest pin ${index + 1}`} loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
            : <img src={`/api/characters/${id}/moodboard/${item.id}/image`} alt="" loading="lazy" />}
        </li>)}
      </ul>])
    }
    const keyByHeading: Record<string, ProfileSection> = Object.fromEntries(Object.entries(PROFILE_SECTION_LABELS).map(([key, label]) => [label, key as ProfileSection]))
    return sections.sort((a, b) => profile.sectionOrder.indexOf(keyByHeading[a[0]]) - profile.sectionOrder.indexOf(keyByHeading[b[0]]))
  }, [profile, data, moodboardItems, id])

  async function saveDraft(publish = false) {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      const checked = characterProfileSchema.safeParse(profile)
      if (!checked.success) throw new Error(`Check “${PROFILE_SECTION_LABELS[checked.error.issues[0].path[0] as ProfileSection] ?? 'your page'}”: something there is too long or in the wrong format.`)
      // The mini site saves into the same draft, maybe in another tab, so whatever wasn't changed here is kept as it is there.
      const { draft, share } = await api<StudioData>(`/character-profiles/${id}`), stored = normalizeCharacterProfile(draft ?? {}, Boolean(share?.showMoodboard)), base = JSON.parse(saved!) as CharacterProfile
      const { changed, clash } = weigh({ ...checked.data, site: base.site }, base, stored, { ...base, ...origin })
      if (clash.length && !await confirmAction(`${partNames(clash)} changed somewhere else too. Replace that with what is on this page?`, 'Replace')) return
      const next = { ...stored, ...pickParts(checked.data, changed) }
      await api(`/character-profiles/${id}/draft`, 'PUT', next)
      setSaved(JSON.stringify(next)); setOrigin({}); setProfile(current => ({ ...next, ...pickParts(current, changedParts(current, profile)) })) // with anything typed since
      if (publish) {
        const result = await api<{ url: string; publishedAt: string }>(`/character-profiles/${id}/publish`, 'POST')
        setMessage(`Profile published: ${result.url}`)
      } else setMessage('Draft saved. It is still private until you publish it.')
      await reload()
    } catch (problem) { setError((problem as Error).message || 'Could not save the public profile.') }
    finally { setBusy(false) }
  }

  async function discardChanges() {
    if (saved && await confirmAction(`Discard your unsaved changes to ${title}'s public page?`, 'Discard changes')) { setProfile(JSON.parse(saved) as CharacterProfile); setOrigin({}); setMessage('') }
  }

  async function unpublish() {
    if (busy || !await confirmAction(`Unpublish ${title}'s public profile sections? The character card share can remain available.`, 'Unpublish sections')) return
    setBusy(true); setError(''); setMessage('')
    try { await api(`/character-profiles/${id}/unpublish`, 'POST'); await reload(); setMessage('Public profile sections are unpublished.') }
    catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }

  /** Something saved on its own, such as a quiz result. False when it failed. */
  async function act(work: () => Promise<string | void>) {
    setBusy(true); setError(''); setMessage('')
    try { const words = await work(); await reload(); if (words) setMessage(words); return true }
    catch (problem) { setError((problem as Error).message); return false } finally { setBusy(false) }
  }

  if (error && !data) return <section><h1 className="page-heading">Public character profile</h1><p role="alert">{error}</p><a href={`#character/${id}`}>Back to character</a></section>
  if (!data) return <section aria-busy="true"><p role="status">Loading public page editor.</p></section>

  function moveSection(key: ProfileSection, direction: -1 | 1) {
    const order = [...profile.sectionOrder], from = order.indexOf(key), to = from + direction
    if (to < 0 || to >= order.length) return
    ;[order[from], order[to]] = [order[to], order[from]]
    setProfile(current => ({ ...current, sectionOrder: order }))
  }

  return <section className="character-profile-studio" aria-labelledby="profile-studio-title">
    <a className="text-action" href={`#character/${id}`}>Back to {data.character.name}</a>
    <h1 id="profile-studio-title" className="page-heading">Edit public page</h1>
    <p className="page-description">Build {title}&rsquo;s page one optional section at a time. Your character card stays a separate feature and remains the featured visual on the shared page.</p>
    <p className="rd-site-invite"><a className="button secondary-button" href={`#mini-site/${id}`}>{profile.site.pages.length ? 'Edit mini site' : 'Make it a mini site'}</a><span>{profile.site.look ? 'Visitors get the mini site once it is published. Its “From the character’s page” pieces show what you write here.' : `Give ${title} a look and little pages of their own. What you wrote here is kept.`}</span></p>
    {error && <p role="alert" className="profile-error">{error}</p>}{message && <p role="status" className="success-pulse">{message}</p>}
    <div className="actions profile-studio-actions"><button type="button" className="secondary-button" onClick={() => { window.location.hash = `character/${id}` }}>Edit character card</button><button type="button" className="secondary-button" disabled={busy} onClick={() => void saveDraft(false)}>{busy ? 'Saving.' : 'Save private draft'}</button>{dirty && <button type="button" className="text-button" disabled={busy} onClick={() => void discardChanges()}>Discard unsaved changes</button>}<button type="button" disabled={busy} onClick={() => void saveDraft(true)}>{busy ? 'Publishing.' : data.share?.publishedAt ? 'Save & publish updates' : 'Publish profile'}</button>{data.share?.publishedAt && <button type="button" className="secondary-button" disabled={busy} onClick={() => void unpublish()}>Unpublish sections</button>}</div>
    {data.share?.url && <p className="field-help">Public page: <a href={data.share.url} target="_blank" rel="noopener noreferrer">{data.share.url}</a>{data.share.publishedAt ? ' · Published' : ' · Card share exists; profile sections are still private'}</p>}
    <div className="profile-studio-grid">
      <div className="profile-studio-sections">
        <details className="tracking-card"><summary>Arrange public sections</summary><p className="field-help">Choose the order visitors see. Hidden or empty sections stay out of the public page.</p><ol className="rd-profile-section-order" aria-label="Public section order">{profile.sectionOrder.map((key, index) => <li key={key}><span>{PROFILE_SECTION_LABELS[key]}</span><div><button type="button" className="secondary-button" aria-label={`Move ${PROFILE_SECTION_LABELS[key]} up`} disabled={index === 0} onClick={() => moveSection(key, -1)}>Move up</button><button type="button" className="secondary-button" aria-label={`Move ${PROFILE_SECTION_LABELS[key]} down`} disabled={index === profile.sectionOrder.length - 1} onClick={() => moveSection(key, 1)}>Move down</button></div></li>)}</ol></details>
        {PROFILE_SECTION_ORDER.map(section => <details key={section} className="tracking-card" open={section === 'introduction'}>
          <summary>{section === 'quicklinks' ? 'Saved links' : PROFILE_SECTION_LABELS[section]}</summary>
          <label className="profile-module-toggle"><input type="checkbox" checked={profile[section].enabled} onChange={event => setModule(section, { ...profile[section], enabled: event.target.checked } as CharacterProfile[typeof section])} /> {TOGGLES[section]}</label>
          <ProfileSectionForm section={section} id={id} profile={profile} setModule={setModule} data={data} busy={busy} act={act} moodboard={{ empty: moodboardItems?.length === 0, error: moodboardError }} />
        </details>)}
      </div>
      <aside className="profile-studio-preview" aria-label="Public profile preview"><section className="tracking-card"><p className="eyebrow">Preview · not published</p><h2><em>{title}</em></h2><p className="field-help">The character card remains the featured visual. <a href={`#character/${id}`}>View card preview</a></p>{previewSections.length ? previewSections.map(([heading, body]) => <article key={heading}><h3>{heading}</h3>{typeof body === 'string' ? <p>{body}</p> : body}</article>) : <p className="field-help">Enable and fill a section to see it here. Empty sections stay hidden.</p>}</section></aside>
    </div>
  </section>
}
