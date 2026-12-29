import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import type { Gif } from '../../routes/gifs'
import { api, apiBlob, apiUpload } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { firstGifFrame } from '../lib/gif-frame'
import { motionLevel } from '../lib/motion'

type Upload = { file: File; tags: string[]; sourceUrl: string }

const describe = (tags: string[]) => tags.length ? `tagged ${tags.join(', ')}` : 'untagged'

/** A character's private gifs: add, filter by tag, save one to post, remove. Never shown in public. */
export default function GifShelf({ characterId, characterName }: { characterId: string; characterName: string }) {
  const base = `/characters/${characterId}/gifs`
  const [gifs, setGifs] = useState<Gif[] | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<File[]>([])
  const [tagText, setTagText] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [linkError, setLinkError] = useState('')
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState<(Upload & { message: string })[]>([])
  const [filter, setFilter] = useState('')
  const [playing, setPlaying] = useState(() => motionLevel() === 'full')
  const [removing, setRemoving] = useState('')
  const [sharing, setSharing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    api<Gif[]>(base).then(rows => { if (active) { setGifs(rows); setError('') } }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [base, attempt])

  // One at a time, so a failure names its own file and the rest still land.
  const upload = async (list: Upload[]) => {
    for (const [i, item] of list.entries()) {
      setProgress(`Adding ${i + 1} of ${list.length}…`)
      const form = new FormData()
      form.set('file', item.file)
      form.set('tags', JSON.stringify(item.tags))
      form.set('sourceUrl', item.sourceUrl)
      try {
        const gif = await apiUpload<Gif>(base, form)
        setGifs(rows => [gif, ...rows ?? []])
      } catch (problem) { setFailed(rows => [...rows, { ...item, message: (problem as Error).message }]) }
    }
    setProgress('')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const tags = tagText.split(',').map(tag => tag.trim()).filter(Boolean)
    setPicked([]); setTagText(''); setSourceUrl(''); setFilter('')
    void upload(picked.map(file => ({ file, tags, sourceUrl: sourceUrl.trim() })))
  }

  const remove = async (gif: Gif) => {
    if (!await confirmAction(`Remove the gif ${describe(gif.tags)} from ${characterName}'s shelf?`, 'Remove gif')) return
    setRemoving(gif.id)
    try {
      await api(`${base}/${gif.id}`, 'DELETE')
      setGifs(rows => rows!.filter(row => row.id !== gif.id)); setError('')
      titleRef.current?.focus() // the pressed button is gone
    } catch (problem) { setError((problem as Error).message) }
    finally { setRemoving('') }
  }

  // On a phone the share sheet can save to photos; elsewhere the link downloads by itself.
  const save = async (event: MouseEvent, gif: Gif) => {
    const name = `gif-${gif.id.slice(0, 8)}.gif`
    if (!window.matchMedia('(pointer: coarse)').matches || !navigator.canShare?.({ files: [new File([], name, { type: 'image/gif' })] })) return
    event.preventDefault()
    if (sharing) return
    setSharing(true); setError('')
    try {
      await navigator.share({ files: [new File([await apiBlob(`${base}/${gif.id}/file`)], name, { type: 'image/gif' })] })
    } catch (problem) {
      // A slow fetch can outlast the tap; the next one is served from the browser cache.
      if ((problem as Error).name !== 'AbortError') setError('Could not share the gif. Choose it again.')
    } finally { setSharing(false) }
  }

  const tags = [...new Set([...(gifs ?? []).flatMap(gif => gif.tags), ...(filter ? [filter] : [])])].sort()
  const shown = (gifs ?? []).filter(gif => !filter || gif.tags.includes(filter))
  // A datalist replaces the whole field, so each suggestion keeps what is already typed.
  const typed = tagText.slice(0, tagText.lastIndexOf(',') + 1)
  const typedTags = typed.split(',').map(tag => tag.trim().toLowerCase())

  return (
    <section className="profile-section rd-gifs" aria-labelledby="gifs-title">
      <div className="profile-section-head">
        <h2 id="gifs-title" ref={titleRef} tabIndex={-1}>Gif shelf</h2>
        {!!gifs?.length && <button type="button" className="secondary-button" onClick={() => setPlaying(!playing)}>{playing ? 'Pause gifs' : 'Play gifs'}</button>}
      </div>

      {!gifs && !error && <p role="status">Loading gifs…</p>}
      {gifs?.length === 0 && <p className="profile-empty">No gifs yet. Add the ones you reach for.</p>}
      {!!gifs?.length && <p className="rd-gifs-hint">Choose a gif to save it.</p>}

      {tags.length > 0 && <div className="rd-chips" role="group" aria-label="Filter gifs by tag">
        {tags.map(tag => <button key={tag} type="button" className="rd-chip" aria-pressed={filter === tag} onClick={() => setFilter(filter === tag ? '' : tag)}>{tag}</button>)}
      </div>}

      {filter && shown.length === 0 && <>
        <p className="profile-empty">No gifs tagged {filter}.</p>
        <button type="button" className="secondary-button" onClick={() => setFilter('')}>Show all</button>
      </>}

      {shown.length > 0 && <ul className="rd-gifs-grid">
        {shown.map(gif => <li key={gif.id}>
          <a className="rd-gif-save" href={`/api${base}/${gif.id}/file?download=1`} download aria-label={`Save gif, ${describe(gif.tags)}`} title={describe(gif.tags)} onClick={event => void save(event, gif)}>
            <GifImage path={`${base}/${gif.id}/file`} still={!playing} label={gif.tags.join(', ')} />
          </a>
          {gif.sourceUrl && <a className="text-button" href={gif.sourceUrl} target="_blank" rel="noopener noreferrer">Open the source</a>}
          <button type="button" className="text-button" aria-label={`Remove gif, ${describe(gif.tags)}`} disabled={removing === gif.id} onClick={() => void remove(gif)}>Remove gif</button>
        </li>)}
      </ul>}

      {failed.map((item, i) => <div key={i} className="rd-gifs-failed" role="alert">
        <span>{item.file.name} was not added. {item.message}</span>
        <button type="button" className="secondary-button" disabled={!!progress} onClick={() => { setFailed(rows => rows.filter(row => row !== item)); void upload([item]) }}>Try again</button>
      </div>)}
      {error && <p className="rd-gifs-failed" role="alert">{error}</p>}
      {error && !gifs && <button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>}
      {sharing && <p role="status">Getting the gif…</p>}
      {progress && <p role="status">{progress}</p>}

      {gifs && <>
        <input ref={fileRef} type="file" accept="image/gif" multiple hidden aria-label="Gif files" onChange={event => { setPicked(Array.from(event.target.files ?? [])); event.target.value = '' }} />
        <button type="button" className={picked.length ? 'secondary-button' : undefined} disabled={!!progress} onClick={() => fileRef.current?.click()}>Add gifs</button>
        {picked.length > 0 && <form className="rd-gifs-form" onSubmit={submit}>
          <label>Tags<input value={tagText} onChange={event => setTagText(event.target.value)} list="gif-tags" placeholder="soft, angry" /></label>
          <datalist id="gif-tags">{tags.filter(tag => !typedTags.includes(tag)).map(tag => <option key={tag} value={typed ? `${typed} ${tag}` : tag} />)}</datalist>
          <label>Source link (optional)<input type="url" pattern="https?://.+" value={sourceUrl} onChange={event => { setSourceUrl(event.target.value); setLinkError('') }} onFocus={() => setLinkError('')} onBlur={event => setLinkError(event.target.validity.valid ? '' : 'Start the link with https:// or http://.')} aria-invalid={!!linkError} aria-describedby={linkError ? 'gif-link-error' : undefined} placeholder="https://" /></label>
          {linkError && <p id="gif-link-error" className="rd-gifs-failed" role="alert">{linkError}</p>}
          <p className="rd-gifs-hint">Separate tags with commas. GIFs can be up to 10 MB each.</p>
          <button type="submit" disabled={!!progress}>Upload {picked.length} gif{picked.length === 1 ? '' : 's'}</button>
        </form>}
      </>}
    </section>
  )
}

// A still tile draws only the first frame, fetched when the tile nears the screen.
function GifImage({ path, still, label }: { path: string; still: boolean; label: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [frame, setFrame] = useState('')
  useEffect(() => {
    if (!still || frame || !('ImageDecoder' in window)) return
    let active = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      apiBlob(path).then(firstGifFrame).then(url => { if (active) setFrame(url) }).catch(() => undefined) // the tags stay
    }, { rootMargin: '200px' })
    observer.observe(ref.current!)
    return () => { active = false; observer.disconnect() }
  }, [path, still, frame])
  const src = still ? frame : `/api${path}`
  return <span ref={ref} className="rd-gif-frame">{src ? <img src={src} alt="" loading="lazy" /> : <span>{label || 'untagged'}</span>}</span>
}
