import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { characterProfileSchema, normalizeCharacterProfile, PROFILE_SECTION_LABELS, type CharacterProfile, type ProfileSection } from '../../shared/character-profile'
import { starterSite, type CharacterSite, type SiteBlock } from '../../shared/character-site'
import { MOODBOARD_LIMIT, parsePlaylist } from '../../shared/embeds'
import { cardTracks, renderSections, songCardHtml, trackListHtml } from '../../shared/profile-sections'
import { contents, openPages, renderSite, type SiteInput } from '../../shared/site-page'
import CardDetails from '../components/CardDetails'
import ProfileSectionForm, { type SectionData } from '../components/ProfileSectionForms'
import SiteBlockForm from '../components/SiteBlockForm'
import { Fold, PictureField, SelectField, Tabs, TextField, UploadPicture, type Pictures } from '../components/SiteFields'
import SiteLook, { PickLook } from '../components/SiteLook'
import SitePages from '../components/SitePages'
import SitePieces, { PieceExtras, PiecePicker } from '../components/SitePieces'
import SitePreview, { type Picked } from '../components/SitePreview'
import { normalizeCard, Side, type CardProfile } from '../components/TradingCard'
import { api, apiUpload, clearDraftLocal, restoreDraftJson, saveDraftLocal, staleGet } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { draftSettled, useDraft } from '../lib/reply-draft'
import { addPiece, pagesInOrder, pickParts, pieceKind, remember, same, sendProfile, updatePiece, weigh, wrongSections, type Step } from '../lib/site-edit'
import { fitImage } from '../lib/uploads'

type Data = { character: { name: string; card: Partial<CardProfile> | null }; draft: unknown; share: { url: string; publishedAt: string | null; showMoodboard: number; live: boolean } | null } & SectionData
type Cast = { id: string; color: string | null; iconObjectKey: string | null; portraitObjectKey: string | null }
type Mood = { id: string; kind: 'image' | 'pin' }
type ShareSettings = { style: string; showPlaylist: number } | null
/** start: what the draft begins from. */
type Loaded = { stored: string; start: { text: string; savedAt: string }; share: Data['share']; data: SectionData; moods: Mood[]; card: CardProfile; /** False when sharing hides the playlist. */ playlist: boolean; input: Omit<SiteInput, 'profile' | 'pageId' | 'pictureUrl' | 'sections' | 'musicHtml'> }

/** The front of the trading card, drawn off screen: the preview takes markup, not components. */
function cardFront(name: string, card: CardProfile, portrait: string | null, color: string | null) {
  const holder = document.createElement('div'), root = createRoot(holder)
  flushSync(() => root.render(<Side side="front" name={name} profile={card} portrait={portrait} uid="site" color={color} />))
  const html = `<div class="public-card"><div class="public-card-inner"><div class="public-card-face">${holder.innerHTML}</div></div></div>`
  root.unmount()
  return html
}

const HINTS: Record<SiteBlock['kind'], string> = {
  note: 'Tap to add a note', facts: 'Tap to fill these in', moments: 'Tap to add a moment', badges: 'Tap to add a badge', sliders: 'Tap to add a slider', people: 'Tap to add someone',
  snapshots: 'Tap to add pictures', pockets: 'Tap to fill their pockets', messages: 'Tap to write the messages', letter: 'Tap to write the letter', section: 'Nothing written here yet',
  buttons: 'Tap to add a button', music: 'Tap to add music', card: 'Turn on the card in sharing to show it here',
}
const HINT_STYLE = '<style>.hint{font-style:italic;opacity:.85}</style>'

// Players and Pinterest pins need scripts, which the preview doesn't run, so it says where they go.
const later = (words: string) => `<p class="hint">${words}</p>`

async function load(id: string): Promise<Loaded> {
  await draftSettled(`site:${id}`)
  const [data, moods, cast, settings] = await Promise.all([api<Data>(`/character-profiles/${id}`), api<Mood[]>(`/characters/${id}/moodboard`), staleGet<Cast[]>('/characters'), api<ShareSettings>(`/characters/${id}/share`)])
  const profile = normalizeCharacterProfile(data.draft ?? {}, Boolean(data.share?.showMoodboard)), stored = JSON.stringify(profile), card = normalizeCard(data.character.card)
  const name = card.nickname.trim() || data.character.name, own = cast.find(row => row.id === id), key = own?.portraitObjectKey || own?.iconObjectKey
  const portraitUrl = key ? `/api/characters/${id}/portrait?v=${encodeURIComponent(key)}` : null
  // Work kept from a failed save goes on from where it started, unless the same part changed on the server since.
  const kept = restoreDraftJson<{ text: string; baseSavedAt: string }>(`site:${id}`)
  const held = kept && weigh(JSON.parse(kept.text) as CharacterProfile, JSON.parse(kept.baseSavedAt) as CharacterProfile, profile)
  return { stored, start: { text: stored, savedAt: !held ? stored : held.clash.length ? JSON.stringify(held.base) : kept.baseSavedAt }, share: data.share, data, moods, card, playlist: !settings || Boolean(settings.showPlaylist), input: {
    name, portraitUrl, pageHref: page => `#${page}`,
    cardHtml: !settings || settings.style === 'card' ? cardFront(name, card, portraitUrl, own?.color ?? null) : '',
    head: HINT_STYLE, footer: '<div class="footer"><span class="footer-brand">RP Thread Buddy</span></div>',
  } }
}

/** Split pane: the controls, and the real page beside them. */
export default function MiniSitePage({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    load(id).then(next => { if (active) setLoaded(next) }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [id, attempt])
  if (loaded) return <Builder id={id} {...loaded} />
  return <section className="rd-site-start" aria-labelledby="site-start">
    <a href={`#character/${id}`}>Back to their page</a>
    <h1 id="site-start">Mini site</h1>
    {error ? <><p role="alert">{error}</p><button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button></> : <p role="status">Opening the mini site…</p>}
  </section>
}

const NARROW = '(max-width:900px)'
const useNarrow = () => useSyncExternalStore(change => { const media = matchMedia(NARROW); media.addEventListener('change', change); return () => media.removeEventListener('change', change) }, () => matchMedia(NARROW).matches)
const TABS = { look: 'Look', pages: 'Pages', page: 'Page' }

/** Sections typed here that can't be saved yet, and what was saved there before. Kept in this tab. */
type Typed = Array<{ section: ProfileSection; words: unknown; was: unknown }>

const wordsOf = (typed: Typed) => Object.fromEntries(typed.map(entry => [entry.section, entry.words])) as Partial<CharacterProfile>

function Builder({ id, stored, start: begin, share: firstShare, data: firstData, moods: firstMoods, card: firstCard, playlist, input: fixed }: { id: string } & Loaded) {
  const draft = useDraft(`site:${id}`, begin, (text, base) => sendProfile(id, text, base))
  // The words exactly as typed; the draft holds the tidied copy that is saved.
  const [first] = useState(() => {
    const profile = JSON.parse(draft.text) as CharacterProfile, typed = (restoreDraftJson<Typed>(`site-typed:${id}`) ?? []).filter(entry => !same(entry.words, profile[entry.section]))
    const current = typed.filter(entry => same(entry.was, profile[entry.section]))
    return { profile: { ...profile, ...wordsOf(current) }, older: typed.filter(entry => !current.includes(entry)) }
  })
  const [profile, setProfile] = useState<CharacterProfile>(first.profile)
  const [older, setOlder] = useState(first.older) // typed over words that changed somewhere else since
  const { site } = profile, wrong = useMemo(() => wrongSections(profile), [profile])
  const [data, setData] = useState(firstData)
  const [moods, setMoods] = useState(firstMoods)
  const [card, setCard] = useState(firstCard)
  const [steps, setSteps] = useState<Step[]>([])
  const [tab, setTab] = useState<keyof typeof TABS>('page')
  const [view, setView] = useState('') // on the Page tab: '' the list, 'add', 'top', or a piece's id
  const [pageId, setPageId] = useState('')
  const [door, setDoor] = useState(false)
  const [side, setSide] = useState<'edit' | 'preview'>('edit')
  const narrow = useNarrow()
  const [phone, setPhone] = useState(narrow)
  const [said, setSaid] = useState('')
  const [share, setShare] = useState(firstShare)
  const [liveText, setLiveText] = useState(firstShare?.live ? stored : '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [sectionProblem, setSectionProblem] = useState('')
  const [published, setPublished] = useState(false)
  const [copied, setCopied] = useState('')
  const focusNext = useRef(''), panelRef = useRef<HTMLElement>(null)

  const pictures = useMemo((): Pictures => {
    const ids = moods.filter(item => item.kind === 'image').map(item => item.id)
    return { ids, url: picture => ids.includes(picture) ? `/api/characters/${id}/moodboard/${picture}/image` : null, full: moods.length >= MOODBOARD_LIMIT, name: fixed.name, characterId: id, add: async file => {
      const form = new FormData(); form.append('image', await fitImage(file, 1200))
      const item = await apiUpload<Mood>(`/characters/${id}/moodboard`, form)
      setMoods(current => [...current, item])
      return item.id
    } }
  }, [moods, id, fixed.name])
  const input = useMemo(() => {
    const pins = moods.length - pictures.ids.length
    const moodboard = (pictures.ids.length ? `<div class="mood-grid">${pictures.ids.map(picture => `<img class="mood-img" src="${pictures.url(picture)}" alt="">`).join('')}</div>` : '')
      + (pins ? later(`${pins} Pinterest ${pins === 1 ? 'pin shows' : 'pins show'} here on the real page.`) : '') + (card.boardUrl ? later('Your Pinterest board shows here on the real page.') : '')
    const tracks = cardTracks(card)
    const musicHtml = songCardHtml(card, false) + (tracks.length ? trackListHtml(tracks) : '') + (playlist && card.playlistUrl && parsePlaylist(card.playlistUrl) ? later('Your playlist plays here on the real page.') : '')
    return { ...fixed, musicHtml, pictureUrl: pictures.url, sections: renderSections(profile, { name: fixed.name, portraitUrl: fixed.portraitUrl, quizzes: data.quizResults.filter(result => result.visibility === 'public'), quicklinks: data.quicklinks, moodboard }) }
  }, [fixed, profile, pictures, moods, data, card, playlist])

  const page = site.pages.find(page => page.id === pageId) ?? pagesInOrder(site)[0]
  const piece = page?.blocks.find(block => block.id === view)
  const { real, open } = useMemo(() => { const real: SiteInput = { ...input, profile, pageId: null }; return { real, open: openPages(real) } }, [input, profile])
  const html = useMemo(() => renderSite({ ...real, pageId: door && site.door ? null : page?.id ?? null, hint: block => block ? HINTS[block.kind] : 'Nothing on this page yet. Tap to add something.' }), [real, door, page?.id, site.door])
  const shows = (block: SiteBlock) => contents(block, real, open) !== ''

  // Moving things in a list, or opening a form, takes the focused button away. This puts focus where the writer now is.
  const focus = (target: string) => { focusNext.current = target }
  useEffect(() => {
    if (!focusNext.current) return
    let element = document.getElementById(focusNext.current)
    if (element?.id === 'site-panel' || element?.id === 'site-form') panelRef.current?.scrollTo(0, 0)
    if (element?.matches('.rd-site-form,.rd-site-row')) element = element.querySelector('input,textarea,select') ?? element.querySelector('a,summary')
    if (element?.matches(':disabled')) element = element.parentElement!.querySelector('button:enabled')
    element?.focus({ preventScroll: element.closest('.rd-site-list,.rd-site-form') === null }); focusNext.current = ''
  })
  useEffect(() => { document.getElementById('site-start')?.focus({ preventScroll: true }) }, [])

  useEffect(() => {
    const saved = JSON.parse(draft.text) as CharacterProfile, typed: Typed = [...older, ...wrong.map(section => ({ section, words: profile[section], was: saved[section] }))]
    if (!typed.length) { clearDraftLocal(`site-typed:${id}`); return }
    saveDraftLocal(`site-typed:${id}`, JSON.stringify(typed))
    const warn = (event: BeforeUnloadEvent) => event.preventDefault() // the copy ends with the tab
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [id, older, wrong, profile, draft.text])

  function put(next: CharacterProfile) {
    // Tidied first, so nothing unsavable reaches the saved copy. A section that can't be saved yet keeps its last good words there.
    const tidy = JSON.stringify(characterProfileSchema.parse({ ...next, ...pickParts(JSON.parse(draft.text) as CharacterProfile, wrongSections(next)) }))
    setProfile(next); setPublished(false); setProblem('')
    if (tidy !== draft.text) draft.setText(tidy)
  }
  function changeAll(next: CharacterProfile, group = '') {
    if (same(next, profile)) return
    setSteps(remember(steps, { was: profile, group: group && `${view}${group}`, at: Date.now() }))
    setSaid(''); put(next)
  }
  const change = (next: CharacterSite, group?: string) => changeAll({ ...profile, site: next }, group)
  function undo() {
    const last = steps.at(-1)
    if (!last) return
    setSteps(steps.slice(0, -1)); put(last.was); setSaid('Undone.')
    if (steps.length === 1) focus('site-panel')
  }
  const show = (next: { tab?: typeof tab; view?: string; page?: string; door?: boolean }) => {
    if (next.tab) setTab(next.tab)
    if (next.page) setPageId(next.page)
    setView(next.view ?? ''); setDoor(next.door ?? false); setSaid('')
    focus('site-panel')
  }
  function pick(picked: Picked) {
    if (picked === 'top') show({ tab: 'page', view: 'top', door })
    else if (picked === 'empty') show({ tab: 'page', view: 'add' })
    else if ('piece' in picked) show({ tab: 'page', view: picked.piece })
    else { setPageId(picked.page); setView(''); setDoor(false); return }
    if (narrow) setSide('edit')
  }
  function start(look: NonNullable<CharacterSite['look']>) {
    const pages = site.pages.length ? site.pages : starterSite(look, site.world, profile, card).pages
    put({ ...profile, site: { ...site, look, pages } }); setSteps([])
    show({ tab: look === 'plain' ? 'look' : 'page' })
    setSaid(look === 'plain' ? 'Start with the colours, then try the rest.' : 'You’re in. Tap anything on the page to change it.')
  }
  async function simple() {
    if (!await confirmAction(`Use the simple page for ${input.name}? The mini site’s pages are kept, and picking a look brings them back.`, 'Use the simple page')) return
    put({ ...profile, site: { ...site, look: null } }); setSteps([]); setSaid(''); focus('site-start')
  }
  async function unpublish() {
    if (!await confirmAction(`Unpublish ${input.name}’s pages? Everything you made is kept, and the link shows just their card.`, 'Unpublish')) return
    setBusy(true); setProblem('')
    try { await api(`/character-profiles/${id}/unpublish`, 'POST'); setShare(share && { ...share, publishedAt: null, live: false }); setLiveText(''); setPublished(false); setSaid('Unpublished. Only you can see the pages now.'); focus('site-panel') }
    catch (problem) { setProblem((problem as Error).message) } finally { setBusy(false) }
  }
  async function publish() {
    if (wrong.length) { setProblem(`Check “${PROFILE_SECTION_LABELS[wrong[0]]}” before you publish: something there can’t be saved.`); return }
    setBusy(true); setProblem(''); setCopied('')
    try {
      const text = draft.text
      if (!await draft.flush()) return // the bar already says why
      const result = await api<{ url: string; publishedAt: string }>(`/character-profiles/${id}/publish`, 'POST')
      setShare({ showMoodboard: 0, ...share, ...result, live: true }); setLiveText(text); setPublished(true); focus('site-live')
    } catch (problem) { setProblem((problem as Error).message) } finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(share!.url); setCopied('Copied') } catch { setCopied('Your browser didn’t allow copying. Press and hold the link to copy it.') }
  }
  function keepTheirs() {
    const theirs = JSON.parse(draft.conflict!.text) as CharacterProfile
    draft.keepTheirs(); setProfile(theirs); setSteps([]); show({})
  }

  /** Quizzes save on their own, outside the draft. */
  async function act(work: () => Promise<string | void>) {
    setBusy(true); setSectionProblem('')
    try { const words = await work(); setData(await api<Data>(`/character-profiles/${id}`)); setSaid(words ?? ''); return true }
    catch (problem) { setSectionProblem((problem as Error).message); return false } finally { setBusy(false) }
  }
  const sectionForm = (section: ProfileSection) => <div className="rd-site-section">
    {wrong.includes(section) && <p role="alert">Not saved yet: something here is too long, or uses a character that isn’t allowed.</p>}
    {sectionProblem && <p role="alert">{sectionProblem}</p>}
    <ProfileSectionForm section={section} id={id} profile={profile} setModule={(key, value, tidied) => tidied ? put({ ...profile, [key]: value }) : changeAll({ ...profile, [key]: value }, key)} data={data} busy={busy} act={act} moodboard={{ empty: !moods.length, error: '' }} />
    {section === 'moodboard' && <UploadPicture pictures={pictures} onAdded={() => setSaid('The picture is on the moodboard.')} />}
    {section === 'moodboard' && <CardDetails id={id} card={card} show="board" onSaved={setCard} />}
  </div>

  const state = wrong.length || draft.conflict || draft.state === 'error' ? 'Not saved' : draft.state !== 'saved' ? 'Saving…' : draft.text === liveText ? 'Live' : share?.publishedAt ? 'Changes not published yet' : site.look || site.pages.length ? 'Saved, only you can see it' : ''
  const bar = <header className="rd-site-bar">
    <a href={`#character/${id}`}>Back to {input.name}</a>
    <p role="status">{state}</p>
    {site.look && <button type="button" className="secondary-button" disabled={!steps.length} onClick={undo}>Undo</button>}
    {share?.publishedAt && <a className="button secondary-button" href={share.url} target="_blank" rel="noopener noreferrer">View page</a>}
    {(site.look || share?.publishedAt) && <button type="button" disabled={busy || Boolean(draft.conflict)} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Publish'}</button>}
    {draft.conflict && <div className="rd-write-notice" role="alert"><p>This character’s page was changed somewhere else too. Nothing more is saved until you choose one.</p>
      <button type="button" className="secondary-button" onClick={draft.keepMine}>Keep this one</button><button type="button" className="secondary-button" onClick={keepTheirs}>Use the other one</button></div>}
    {draft.state === 'error' && <div className="rd-write-notice" role="alert"><p>Not saved yet. Your work is still here. {draft.error}</p><button type="button" className="secondary-button" onClick={() => void draft.flush()}>Try again</button></div>}
    {older.length > 0 && <div className="rd-write-notice" role="alert"><p>{older.map(entry => `“${PROFILE_SECTION_LABELS[entry.section]}”`).join(' and ')} changed somewhere else after you typed in it here. What you typed isn’t saved yet.</p>
      <button type="button" className="secondary-button" onClick={() => { changeAll({ ...profile, ...wordsOf(older) }); setOlder([]) }}>Use what I typed here</button><button type="button" className="secondary-button" onClick={() => setOlder([])}>Keep the newer words</button></div>}
    {problem && <p className="rd-write-notice" role="alert">{problem}</p>}
    {published && share && <div className="rd-write-notice rd-site-live" id="site-live" tabIndex={-1}><p>Your page is live. <a href={share.url} target="_blank" rel="noopener noreferrer">{share.url.replace(/^https?:\/\//u, '')}</a></p>
      <button type="button" className="secondary-button" onClick={() => void copy()}>Copy link</button><span role="status">{copied}</span></div>}
  </header>

  if (!site.look) return <div className="rd-site">{bar}<div className="rd-site-first"><PickLook site={site} input={real} onChange={change} onPick={start} /></div></div>

  const leave = (words: string) => { setView(''); setSaid(words); focus('site-panel') }
  const pageTab = () => {
    if (!page) return null
    const back = <button type="button" className="text-button" onClick={() => show({})}>Back to {page.name}</button>
    if (view === 'add') return <>{back}<h2>Add something</h2><PiecePicker world={site.world} card={card} sections={input.sections} onAdd={block => { change(addPiece(site, page.id, block)); setView(block.id); focus('site-form') }} /></>
    if (view === 'top') return <>{back}<h2>Top of the page</h2><div className="rd-site-form" id="site-form">
      <TextField label="Tagline (optional)" max={120} value={site.tagline} onChange={tagline => change({ ...site, tagline }, 'tagline')} help="One line under their name, on every page." />
      <PictureField label="Header picture" value={site.banner} pictures={pictures} onChange={banner => change({ ...site, banner }, 'banner')} />
      <p>Their name and picture come from their character card. <a href={`#character/${id}`}>Change them on {input.name}’s page</a></p>
    </div></>
    if (piece) return <>{back}<h2>{pieceKind(piece)}</h2>
      <div id="site-form" className="rd-site-form"><SiteBlockForm key={piece.id} block={piece} site={site} open={open} pictures={pictures} section={sectionForm} music={<>{!playlist && <p className="field-help">Sharing hides the playlist right now. Turn on “Show playlist” under Share on {input.name}’s page to let visitors play it.</p>}<CardDetails id={id} card={card} show="music" onSaved={setCard} /></>} focus={focus} onChange={(block, group) => change(updatePiece(site, block), group)} /></div>
      <Fold key={`more-${piece.id}`} title="Size, folding and more">{() => <PieceExtras block={piece} page={page} site={site} onChange={change} onLeave={leave} />}</Fold></>
    return <>
      <SelectField label="Page" value={page.id} options={pagesInOrder(site).map(page => [page.id, `${page.under ? '– ' : ''}${page.name}`] as const)} onChange={next => { setPageId(next); setDoor(false) }} />
      <SitePieces page={page} site={site} shows={shows} onChange={change} onPick={next => show({ view: next })} onAdd={() => show({ view: 'add' })} onLeave={leave} focus={focus} />
    </>
  }

  return <div className="rd-site">
    <h1 className="visually-hidden">Mini site for {input.name}</h1>
    {bar}
    {narrow && <Tabs label="Edit or preview" tabs={{ edit: 'Edit', preview: 'Preview' }} value={side} onChange={setSide} panel={`site-${side}`} />}
    <section className="rd-site-panel" ref={panelRef} id="site-edit" aria-label="Edit" hidden={narrow && side !== 'edit'}>
      <Tabs label="What to edit" tabs={{ ...TABS, page: page?.name ?? 'Page' }} value={tab} onChange={next => { setTab(next); setView(''); setDoor(false); setSaid('') }} panel="site-panel" />
      <p className="rd-site-said" role="status">{said}</p>
      <div id="site-panel" role="tabpanel" tabIndex={-1} aria-labelledby={`site-tab-${tab}`}>
        {tab === 'look' && <SiteLook site={site} input={real} onChange={change} onSimple={() => void simple()} onUnpublish={share?.publishedAt ? () => void unpublish() : undefined} />}
        {tab === 'pages' && <SitePages site={site} open={open} onChange={change} onOpen={next => show({ tab: 'page', page: next })} onDoor={() => { setDoor(true) }} say={setSaid} focus={focus} />}
        {tab === 'page' && pageTab()}
      </div>
    </section>
    <section className="rd-site-view" id="site-preview" aria-label="Preview" hidden={narrow && side !== 'preview'}>
      <div className="rd-site-widths" role="group" aria-label="Preview size">
        <button type="button" className="secondary-button" aria-pressed={!phone} onClick={() => setPhone(false)}>Computer</button>
        <button type="button" className="secondary-button" aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
        <span className="field-help">Tap or click anything to change it</span>
      </div>
      <SitePreview html={html} phone={phone} selected={tab === 'page' && (piece || view === 'top') ? view : ''} onPick={pick} />
    </section>
  </div>
}
