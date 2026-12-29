import { useEffect, useState, type FormEvent } from 'react'
import type { CharacterProfile, ProfileSection } from '../../shared/character-profile'
import { api, clearDraftLocal, restoreDraftJson, saveDraftLocal } from '../lib/api'
import { confirmAction } from '../lib/confirm'

type QuizSource = { id: string; title: string; sourceUrl: string; category: string; description: string; tags: string[] }
type QuizResult = { id: string; quizSourceId: string | null; quizTitle: string | null; sourceUrl: string | null; resultTitle: string; resultText: string; notes: string; completedAt: string; visibility: 'private' | 'public' }
export type SectionData = { quizSources: QuizSource[]; quizResults: QuizResult[]; quicklinks: Array<{ id: string; label: string; url: string }> }
/** Runs a save of its own and fetches the data again. The words are shown when it worked; false means it didn't. */
type Act = (work: () => Promise<string | void>) => Promise<boolean>
type Props = {
  section: ProfileSection; id: string; profile: CharacterProfile; /** tidied: only blank lines and spaces went away, so there is nothing to undo. */
  setModule: <K extends ProfileSection>(key: K, value: CharacterProfile[K], tidied?: boolean) => void
  data: SectionData; busy: boolean; act: Act; moodboard: { empty: boolean; error: string }
}

const lines = (value: string) => value.split(/\r?\n/u).map(line => line.trim()).filter(Boolean)
const NO_SOURCE = () => ({ title: '', sourceUrl: '', category: '', description: '', tagsText: '' })
const NO_RESULT = () => ({ id: '', quizSourceId: '', resultTitle: '', resultText: '', notes: '', completedAt: new Date().toISOString().slice(0, 10), visibility: 'private' as 'private' | 'public' })

/** The fields of one section of a character's page. The simple page and the mini site edit the same words with it. */
export default function ProfileSectionForm({ section, id, profile, setModule, data, busy, act, moodboard }: Props) {
  // Tidied on blur, not per keystroke: trimming while typing ate every space and new line.
  const listField = (label: string, value: string[], change: (value: string[], tidied?: boolean) => void, help: string) => <label className="sprint-field">{label}<textarea rows={4} value={value.join('\n')} onChange={event => change(event.target.value.split('\n'))} onBlur={() => change(lines(value.join('\n')), true)} /><span className="field-help">{help}</span></label>
  switch (section) {
    case 'introduction': return <><label className="sprint-field">Short introduction<textarea rows={4} maxLength={800} value={profile.introduction.text} onChange={event => setModule('introduction', { ...profile.introduction, text: event.target.value })} /></label></>
    case 'biography': return <><label className="sprint-field">Biography<textarea rows={8} maxLength={6000} value={profile.biography.text} onChange={event => setModule('biography', { ...profile.biography, text: event.target.value })} /></label></>
    case 'basics': return <><div className="sprint-form">{(['pronouns','age','birthday','occupation','location'] as const).map(field => <label className="sprint-field" key={field}>{field[0].toUpperCase()+field.slice(1)}<input maxLength={100} value={profile.basics[field]} onChange={event => setModule('basics', { ...profile.basics, [field]: event.target.value })} /></label>)}</div><p className="field-help">Only what you write here is shown. Your private notes about this character stay private.</p></>
    case 'personality': return <><label className="sprint-field">Personality summary<textarea rows={5} maxLength={3000} value={profile.personality.summary} onChange={event => setModule('personality', { ...profile.personality, summary: event.target.value })} /></label>{listField('Traits', profile.personality.traits, (traits, tidied) => setModule('personality', { ...profile.personality, traits }, tidied), 'One trait per line.')}</>
    case 'relationships': return <>{listField('Relationship notes', profile.relationships.entries, (entries, tidied) => setModule('relationships', { ...profile.relationships, entries }, tidied), 'One per line: name, relationship, a short note.')}</>
    case 'wishlist': return <>{listField('Entries', profile.wishlist.entries, (entries, tidied) => setModule('wishlist', { ...profile.wishlist, entries }, tidied), "Plots and dynamics you'd like. One per line. Anyone with your page link can read this.")}</>
    case 'quotes': return <>{listField('Quotes', profile.quotes.entries, (entries, tidied) => setModule('quotes', { ...profile.quotes, entries }, tidied), 'One quote per line.')}</>
    case 'songs': return <>{listField('Songs', profile.songs.entries, (entries, tidied) => setModule('songs', { ...profile.songs, entries }, tidied), 'One song per line: title, artist, link if you like.')}</>
    case 'trivia': return <>{listField('Entries', profile.trivia.entries, (entries, tidied) => setModule('trivia', { ...profile.trivia, entries }, tidied), 'One fact or headcanon per line.')}</>
    case 'social': return <><p className="field-help">A pretend profile for your character. It isn’t linked to any real account. Their portrait is the profile picture, and posts are words only.</p><div className="sprint-form"><label className="sprint-field">Profile format<select value={profile.social.format} onChange={event => setModule('social', { ...profile.social, format: event.target.value as CharacterProfile['social']['format'] })}><option value="short-posts">Short posts</option><option value="photo-journal">Photo journal</option><option value="media-shelf">Media shelf</option></select></label><label className="sprint-field">Display name<input maxLength={80} value={profile.social.displayName} onChange={event => setModule('social', { ...profile.social, displayName: event.target.value })} /></label><label className="sprint-field">Username<input maxLength={40} value={profile.social.username} onChange={event => setModule('social', { ...profile.social, username: event.target.value })} /></label><label className="sprint-field">Accent color<input type="color" value={profile.social.accentColor} onChange={event => setModule('social', { ...profile.social, accentColor: event.target.value })} /></label></div><label className="sprint-field">Bio<textarea rows={3} maxLength={500} value={profile.social.bio} onChange={event => setModule('social', { ...profile.social, bio: event.target.value })} /></label>{listField('Posts', profile.social.posts, (posts, tidied) => setModule('social', { ...profile.social, posts }, tidied), 'One post or caption per line.')}<div className="sprint-form"><label className="sprint-field">Followers (optional)<input type="number" min="0" max="999999999" value={profile.social.followers ?? ''} onChange={event => setModule('social', { ...profile.social, followers: event.target.value === '' ? null : Number(event.target.value) })} /></label><label className="sprint-field">Following (optional)<input type="number" min="0" max="999999999" value={profile.social.following ?? ''} onChange={event => setModule('social', { ...profile.social, following: event.target.value === '' ? null : Number(event.target.value) })} /></label></div></>
    case 'quicklinks': return <><p className="field-help">These are the links you saved for this character. Your private notes and drafts are never shown.</p>{data.quicklinks.map(link => <p key={link.id}><strong>{link.label}</strong> · {link.url}</p>)}</>
    case 'quizzes': return <QuizForms id={id} data={data} busy={busy} act={act} />
    case 'moodboard': return <>
      {moodboard.error && <p role="alert" className="rd-profile-error">{moodboard.error}</p>}
      {moodboard.empty && <p className="field-help">Add an image or Pinterest pin to show this section.</p>}
      <a className="text-action rd-studio-moodboard-link" href={`#character/${id}`}>Manage moodboard</a>
    </>
  }
}

/** A form whose fields stay in this tab until it is saved, so closing it or a reload loses nothing. */
function useKeptForm<T extends object>(key: string, blank: () => T) {
  const [form, setForm] = useState<T>(() => restoreDraftJson<T>(key) ?? blank())
  useEffect(() => { const text = JSON.stringify(form); if (text === JSON.stringify(blank())) clearDraftLocal(key); else saveDraftLocal(key, text) }, [key, form]) // blank never changes
  // Cleared here as well: the form may be off the page by the time its save ends.
  return [form, setForm, () => { clearDraftLocal(key); setForm(blank()) }] as const
}

function QuizForms({ id, data, busy, act }: Pick<Props, 'id' | 'data' | 'busy' | 'act'>) {
  const [sourceForm, setSourceForm, clearSource] = useKeptForm(`quiz-source:${id}`, NO_SOURCE)
  const [resultForm, setResultForm, clearResult] = useKeptForm(`quiz-result:${id}`, NO_RESULT)

  async function saveSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    let sourceId = ''
    if (await act(async () => {
      const source = await api<QuizSource & { reused?: boolean }>('/character-profiles/sources', 'POST', { title: sourceForm.title, sourceUrl: sourceForm.sourceUrl, category: sourceForm.category, description: sourceForm.description, tags: lines(sourceForm.tagsText) })
      sourceId = source.id
      return source.reused ? 'That quiz source was already saved; selected it for this result.' : 'Quiz source saved.'
    })) { clearSource(); setResultForm(current => ({ ...current, quizSourceId: sourceId })) }
  }

  async function saveResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = { quizSourceId: resultForm.quizSourceId || null, resultTitle: resultForm.resultTitle, resultText: resultForm.resultText, notes: resultForm.notes, completedAt: new Date(`${resultForm.completedAt}T12:00:00.000Z`).toISOString(), visibility: resultForm.visibility }
    if (await act(async () => {
      await api(`/character-profiles/${id}/quizzes${resultForm.id ? `/${resultForm.id}` : ''}`, resultForm.id ? 'PUT' : 'POST', payload)
      return 'Quiz result saved.'
    })) clearResult()
  }

  return <>
    <p className="field-help">Results stay private until you choose to show them. They are words only, so screenshots can’t be added.</p>
    <form className="stack-form" onSubmit={event => void saveSource(event)}><h3>Save a quiz</h3><p className="field-help">Save it once, then use it for any of your characters.</p><label>Quiz title<input required maxLength={120} value={sourceForm.title} onChange={event => setSourceForm({ ...sourceForm, title: event.target.value })} /></label><label>Source URL<input type="url" required maxLength={2048} value={sourceForm.sourceUrl} onChange={event => setSourceForm({ ...sourceForm, sourceUrl: event.target.value })} placeholder="https://" /><span className="field-help">The quiz’s web address.</span></label><label>Category<input maxLength={80} value={sourceForm.category} onChange={event => setSourceForm({ ...sourceForm, category: event.target.value })} /><span className="field-help">Such as personality or alignment.</span></label><label>Description<input maxLength={1000} value={sourceForm.description} onChange={event => setSourceForm({ ...sourceForm, description: event.target.value })} /></label><label>Tags (one per line)<textarea rows={2} maxLength={500} value={sourceForm.tagsText} onChange={event => setSourceForm({ ...sourceForm, tagsText: event.target.value })} /></label><button type="submit" disabled={busy}>{busy ? 'Saving.' : 'Save quiz source'}</button></form>
    {data.quizSources.length > 0 && <ul className="profile-quiz-sources">{data.quizSources.map(source => <li key={source.id}><div><strong>{source.title}</strong><a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">Open source</a></div><button type="button" className="secondary-button" disabled={busy} onClick={async () => { if (!await confirmAction(`Remove ${source.title} from the quiz library? Existing results will stay, without the source link.`, 'Remove quiz link')) return; if (await act(() => api(`/character-profiles/sources/${source.id}`, 'DELETE'))) setResultForm(current => current.quizSourceId === source.id ? { ...current, quizSourceId: '' } : current) }}>Remove source</button></li>)}</ul>}
    <form className="stack-form" onSubmit={event => void saveResult(event)}><h3>{resultForm.id ? 'Edit quiz result' : 'Add their result'}</h3><label>Quiz source<select value={resultForm.quizSourceId} onChange={event => setResultForm({ ...resultForm, quizSourceId: event.target.value })}><option value="">No saved quiz</option>{data.quizSources.map(source => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label><label>Result title<input required maxLength={160} value={resultForm.resultTitle} onChange={event => setResultForm({ ...resultForm, resultTitle: event.target.value })} /></label><label>Result text<textarea rows={4} maxLength={5000} value={resultForm.resultText} onChange={event => setResultForm({ ...resultForm, resultText: event.target.value })} /></label><label>Private notes<textarea rows={3} maxLength={3000} value={resultForm.notes} onChange={event => setResultForm({ ...resultForm, notes: event.target.value })} /></label><label>Date completed<input type="date" required value={resultForm.completedAt} onChange={event => setResultForm({ ...resultForm, completedAt: event.target.value })} /></label><label>Visibility<select value={resultForm.visibility} onChange={event => setResultForm({ ...resultForm, visibility: event.target.value as 'private'|'public' })}><option value="private">Private</option><option value="public">Shown on their page</option></select></label><div className="actions"><button type="submit" disabled={busy}>{busy ? 'Saving.' : resultForm.id ? 'Update result' : 'Save result'}</button>{resultForm.id && <button type="button" className="secondary-button" onClick={clearResult}>Cancel edit</button>}</div></form>
    {data.quizResults.length > 0 && <ul className="profile-quiz-sources">{data.quizResults.map(result => <li key={result.id}><div><strong>{result.resultTitle}</strong><span>{result.quizTitle ?? 'No saved quiz'} · {result.visibility === 'public' ? 'Shown on their page' : 'Private'} · {new Date(result.completedAt).toLocaleDateString()}</span></div><div className="actions"><button type="button" className="secondary-button" onClick={() => setResultForm({ id: result.id, quizSourceId: result.quizSourceId ?? '', resultTitle: result.resultTitle, resultText: result.resultText, notes: result.notes, completedAt: result.completedAt.slice(0, 10), visibility: result.visibility })}>Edit</button><button type="button" className="danger-button" disabled={busy} onClick={async () => { if (!await confirmAction(`Delete the result “${result.resultTitle}”?`, 'Delete result')) return; if (await act(() => api(`/character-profiles/${id}/quizzes/${result.id}`, 'DELETE')) && resultForm.id === result.id) clearResult() }}>Delete</button></div></li>)}</ul>}
  </>
}
