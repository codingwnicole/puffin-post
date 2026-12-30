import { confirmAction } from '../lib/confirm'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api, apiUpload, staleGet, type TrackingOptions } from '../lib/api'
import { useNativeDialog } from '../lib/dialog'
import TradingCard, { downloadCard, emptyCard, normalizeCard, type CardProfile, type CardStats } from '../components/TradingCard'
import CardEditor from '../components/CardEditor'
import MiniSiteLink from '../components/MiniSiteLink'
import SharePanel from '../components/SharePanel'
import GifShelf from '../components/GifShelf'
import { cardPieces } from '../../shared/character-site'
import { MOODBOARD_LIMIT } from '../../shared/embeds'
import { fitImage, IMAGE_ACCEPT, IMAGE_HINT } from '../lib/uploads'
import type { InboxBranch } from '../../db/repositories/branches'
import BranchRow from '../components/BranchRow'

type Character = { id: string; name: string; color: string | null; state: string; notes: string | null; iconObjectKey: string | null; portraitObjectKey: string | null; card?: CardProfile | null; shareUrl?: string | null; threadCounts?: { total: number; mine: number; theirs: number } }
type Group = { id: string; name: string; characterIds: string[] }
type MoodboardItem = { id: string; kind: 'image' | 'pin'; pinId: string | null; position: number }

export default function CharacterProfilePage({ id }: { id: string }) {
  const [rows, setRows] = useState<Character[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [branches, setBranches] = useState<InboxBranch[]>([])
  const [trackingOptions, setTrackingOptions] = useState<TrackingOptions>({ characters: [], partners: [] })
  const [threadLoadError, setThreadLoadError] = useState('')
  const [items, setItems] = useState<MoodboardItem[]>([])
  const [card, setCard] = useState<CardProfile | null>(null)
  const [portraitVersion, setPortraitVersion] = useState<number | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editingCard, setEditingCard] = useState(false)
  const [showCard, setShowCard] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [pinUrl, setPinUrl] = useState('')
  const overlayRef = useRef<HTMLDialogElement>(null)
  const cardAreaRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(true)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  useNativeDialog(overlayRef, showCard)
  const closeProfileCard = () => { overlayRef.current?.close(); setShowCard(false) }

  // One reload re-reads everything the page owns: the cast (to find this character), its RP
  // sections and thread counts (on the character), the card, and the moodboard tiles.
  const reload = async (active: () => boolean = () => activeRef.current) => {
    try {
      const [characters, groupRows, board, inbox, options] = await Promise.all([
        staleGet<Character[]>('/characters'),
        staleGet<Group[]>('/rp-groups'),
        api<MoodboardItem[]>(`/characters/${id}/moodboard`).catch(() => [] as MoodboardItem[]),
        api<{branches:InboxBranch[]}>(`/inbox?characterId=${encodeURIComponent(id)}`).then(data => ({ branches: data.branches, loadError: '' }), problem => ({ branches: [] as InboxBranch[], loadError: (problem as Error).message })),
        staleGet<TrackingOptions>('/starters/options').catch(() => ({ characters: [], partners: [] })),
      ])
      if (!active()) return
      setRows(characters); setGroups(groupRows);
      setBranches(inbox.branches); setTrackingOptions(options); setThreadLoadError(inbox.loadError)
      const boardItems = Array.isArray(board) ? board : (board as { items?: MoodboardItem[] }).items ?? []
      setItems(boardItems)
      const match = characters.find(c => c.id === id)
      setCard(normalizeCard(match?.card))
    } catch (problem) { if (active()) setError(problem instanceof Error ? problem.message : 'Something went wrong') }
    finally { if (active()) setLoading(false) }
  }

  useEffect(() => { let active = true; activeRef.current = true; void reload(() => active); return () => { active = false; activeRef.current = false } }, [id])

  const act = async (run: () => Promise<void>) => {
    setBusy(true)
    try { await run(); setError(null); await reload() }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Something went wrong') }
    finally { setBusy(false) }
  }

  const move = (index: number, dir: -1 | 1) => {
    if (!items[index + dir] || busy) return
    // PUT /order takes the full sequence; only these two tiles change.
    void act(async () => {
      const order = items.map(item => item.id)
      ;[order[index], order[index + dir]] = [order[index + dir], order[index]]
      await api(`/characters/${id}/moodboard/order`, 'PUT', { ids: order })
    })
  }

  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length) return
    setBusy(true)
    try {
      setError(null)
      for (const file of files) {
        const form = new FormData()
        form.append('image', await fitImage(file, 1200))
        await apiUpload(`/characters/${id}/moodboard`, form)
      }
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Something went wrong') }
    // Even after a failure, so the pictures saved before it show.
    await reload()
    setBusy(false)
  }

  const addPin = (event: FormEvent) => {
    event.preventDefault()
    const url = pinUrl.trim()
    if (!url) return
    setPinUrl('')
    void act(async () => { await api(`/characters/${id}/moodboard/pin`, 'POST', { url }) })
  }

  if (loading) {
    return <section aria-busy="true" className="profile-missing rd-profile-missing"><p>Loading…</p></section>
  }
  const row = rows.find(character => character.id === id)
  if (!row) {
    return (
        <section aria-labelledby="profile-title" className="profile-missing rd-profile-missing">
        <h1 id="profile-title">Character not found</h1>
        <a href="#characters">Back to characters</a>
      </section>
    )
  }

  const rpGroups = groups.filter(group => group.characterIds.includes(id))
  const stats: CardStats = { ...(rows.find(row => row.id === id)?.threadCounts ?? { total: 0, mine: 0, theirs: 0 }), rps: rpGroups.map(group => group.name) }
  const profile = card ?? emptyCard()
  const written = cardPieces(profile, 'other')

  // /portrait already falls back to the legacy icon, so older cards retain their original art.
  const portraitKey = row.portraitObjectKey ?? row.iconObjectKey
  const portrait = portraitKey ? `/api/characters/${id}/portrait?v=${portraitVersion ?? portraitKey}` : null

  // CardEditor's "Upload portrait": the card art, separate from the character's icon.
  const uploadPortrait = async (file: File) => {
    const form = new FormData()
    form.set('image', file)
    await apiUpload(`/characters/${id}/portrait`, form)
    setPortraitVersion(Date.now())
  }

  return (
    <div className="profile-page rd-profile-page">
      {/* Same identity name as the card on the Characters page, so the name glides between the two. */}
      <header className="profile-header rd-profile-hero" style={{ viewTransitionName: `character-${row.id}` }}>
        <div className="profile-preview rd-profile-preview" ref={cardAreaRef}>
          <TradingCard name={row.name} color={row.color} profile={profile} stats={stats} portrait={portrait} link={row.shareUrl} />
        </div>
        <div className="profile-header-text">
          <h1>{row.name}</h1>
          <p className="profile-sections">
            <strong>RPs</strong>
            {rpGroups.length ? <span>{rpGroups.map(group => group.name).join(' / ')}</span> : <span>Not sorted yet</span>}
          </p>
          <p className="profile-stats">{stats.total} thread{stats.total === 1 ? '' : 's'} · your turn on {stats.mine} · their turn on {stats.theirs}</p>
          <div className="profile-actions">
            <button type="button" className="secondary-button" onClick={() => setShowCard(true)}>View card</button>
            <button type="button" onClick={() => setEditingCard(true)}>Edit card</button>
            <MiniSiteLink characterId={row.id} />
            <button type="button" className="secondary-button" onClick={() => setSharing(true)}>Share</button>
            <a className="button secondary-button" href={'#dashboard?characterId=' + encodeURIComponent(row.id)}>View threads</a>
            <a href="#characters">Back to characters</a>
          </div>
        </div>
      </header>

      {showCard && <dialog className="profile-overlay rd-dialog rd-profile-card-dialog" aria-label={`${row.name}'s card`} ref={overlayRef} onCancel={event => { event.preventDefault(); closeProfileCard() }} onClick={event => { if (event.target === event.currentTarget) closeProfileCard() }}>
        <div className="profile-overlay-card rd-dialog-card">
          <TradingCard name={row.name} color={row.color} profile={profile} stats={stats} portrait={portrait} link={row.shareUrl} />
          <div className="profile-overlay-actions">
            <button type="button" disabled={downloading} onClick={async () => { try { setDownloading(true); await downloadCard(overlayRef.current!, row.name) } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not download the card') } finally { setDownloading(false) } }}>{downloading ? 'Preparing…' : 'Download'}</button>
            <button type="button" onClick={closeProfileCard}>Close</button>
          </div>
        </div>
      </dialog>}

      <div className="profile-content rd-profile-content">
        <div className="rd-profile-main">
          <section className="profile-section rd-profile-moodboard" aria-labelledby="moodboard-title">
            <div className="profile-section-head"><div><h2 id="moodboard-title">Moodboard</h2></div><span>{items.length} of {MOODBOARD_LIMIT}</span></div>
            <ul className="profile-grid" aria-label="Moodboard tiles">
              {/* One row of empty slots after the last image, not the whole board: the threads sit below this. */}
              {Array.from({ length: Math.min(MOODBOARD_LIMIT, (Math.floor(items.length / 3) + 1) * 3) }, (_, i) => {
                const item = items[i]
                return item ? (
                  <li key={item.id} className="profile-tile">
                    {item.kind === 'pin'
                      ? <iframe src={`https://assets.pinterest.com/ext/embed.html?id=${item.pinId}`} width="100%" height="320" loading="lazy" title={`Pinterest pin ${i + 1}`} sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
                      : <img src={`/api/characters/${id}/moodboard/${item.id}/image`} loading="lazy" alt="" />}
                    <div className="profile-tile-actions">
                      <button type="button" disabled={i === 0 || busy} onClick={() => move(i, -1)}>Move earlier</button>
                      <button type="button" disabled={i === items.length - 1 || busy} onClick={() => move(i, 1)}>Move later</button>
                      <button type="button" disabled={busy} onClick={async () => { if (await confirmAction(`Remove this from ${row.name}'s moodboard?`, 'Remove from moodboard')) await act(async () => { await api(`/characters/${id}/moodboard/${item.id}`, 'DELETE') }) }}>Remove</button>
                    </div>
                  </li>
                ) : <li key={`empty-${i}`} className="profile-empty-tile" aria-label={`Empty moodboard slot ${i + 1}`}><span>{String(i + 1).padStart(2, '0')}</span></li>
              })}
            </ul>
            {items.length === 0 && <p className="profile-empty">Upload 8–12 images that feel like this character, or add pins from Pinterest.</p>}
            <div className="profile-controls">
              <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={onFiles} aria-label="Moodboard images" />
              <button type="button" disabled={busy || items.length >= MOODBOARD_LIMIT} onClick={() => fileRef.current?.click()}>Add images</button>
              <form className="profile-pin-form" onSubmit={addPin}>
                <label htmlFor="profile-pin-url">Pinterest pin link</label>
                <input id="profile-pin-url" type="url" required value={pinUrl} onChange={event => setPinUrl(event.target.value)} placeholder="https://pinterest.com/pin/." disabled={busy || items.length >= MOODBOARD_LIMIT} />
                <button type="submit" className="secondary-button" disabled={busy || items.length >= MOODBOARD_LIMIT}>Add a Pinterest pin</button>
              </form>
              <p className="upload-hint">{IMAGE_HINT}</p>
            </div>
          </section>

          <GifShelf key={id} characterId={id} characterName={row.name} />
        </div>

        <aside className="rd-profile-sidebar">
          <section className="profile-section rd-profile-stats" aria-labelledby="profile-stats-title">
            <div className="profile-section-head"><div><h2 id="profile-stats-title">Thread stats</h2></div></div>
            <div className="rd-profile-counts"><div><strong>{stats.total}</strong><span>threads</span></div><div><strong>{stats.mine}</strong><span>your turn</span></div><div><strong>{stats.theirs}</strong><span>their turn</span></div></div>
            <p className="rd-profile-rps">Writes in {rpGroups.length ? rpGroups.map(group => group.name).join(' · ') : 'no RP yet'}</p>
          </section>

          {/* Written on the card before it was slimmed down. Shown so nobody has to wonder where it went. */}
          {written.some(block => block.kind !== 'music') && <section className="profile-section rd-profile-about" aria-labelledby="profile-about-title">
            <div className="profile-section-head"><div><h2 id="profile-about-title">For their mini site</h2></div></div>
            <dl className="rd-profile-details">{written.map(block => block.kind === 'facts' ? block.rows.map(line => <div key={line.label}><dt>{line.label}</dt><dd>{line.value}</dd></div>)
              : block.kind === 'note' && <div key={block.title} className="rd-profile-detail-wide"><dt>{block.title}</dt><dd>{block.text}</dd></div>)}</dl>
            <p className="field-help">This used to be on the card. A new mini site starts with it. In one you already have, it’s under Add something.</p>
          </section>}
        </aside>

        <section className="profile-section rd-profile-threads" aria-labelledby="profile-threads-title">
          <div className="profile-section-head rd-profile-threads-head">
            <div><h2 id="profile-threads-title">Tracked threads</h2></div>
            <a className="text-button" href={'#dashboard?characterId=' + encodeURIComponent(row.id)}>Open in Home</a>
          </div>
          {threadLoadError
            ? <p role="alert" className="profile-empty">Could not load this character's threads. <a href={'#dashboard?characterId=' + encodeURIComponent(row.id)}>Open the filtered list.</a></p>
            : branches.length
            ? <div className="rd-profile-thread-list">{branches.map(branch => <BranchRow key={branch.id} branch={branch} options={trackingOptions} onChange={reload} color={row.color} />)}</div>
            : <p className="profile-empty">No active threads for {row.name} yet. <a href={'#dashboard?characterId=' + encodeURIComponent(row.id)}>Add one from Home.</a></p>}
        </section>
      </div>

      {error && <p className="profile-error rd-profile-error" role="alert">{error}</p>}
      {editingCard && (
        <CardEditor
          row={row}
          stats={stats}
          portrait={portrait}
          upload={file => uploadPortrait(file).then(() => reload())}
          close={() => setEditingCard(false)}
          saved={reload}
        />
      )}
      {sharing && (
        <SharePanel
          character={row}
          counts={{ total: stats.total, mine: stats.mine, theirs: stats.theirs }}
          cardRef={cardAreaRef}
          close={() => setSharing(false)}
          onChanged={reload}
        />
      )}
    </div>
  )
}
