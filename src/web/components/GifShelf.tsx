import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import type { Gif } from '../../routes/gifs'
import { api, apiBlob, apiUpload } from '../lib/api'
import { confirmAction } from '../lib/confirm'
import { firstGifFrame } from '../lib/gif-frame'
import { motionLevel } from '../lib/motion'

type Upload = { file: File; tags: string[]; sourceUrl: string }

// Said before anything is sent; the server checks all of it again.
const fileProblem = (file: File) => file.type !== 'image/gif' ? 'Use a GIF image' : file.size > 10 * 1024 * 1024 ? 'GIFs can be up to 10 MB' : ''
const tagProblem = (tags: string[]) => new Set(tags.map(tag => tag.toLowerCase())).size > 12 ? 'Use up to 12 tags.' : tags.some(tag => tag.length > 40) ? 'Keep each tag to 40 characters or fewer.' : ''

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
  const [tagError, setTagError] = useState('')
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState<(Upload & { message: string; final?: boolean })[]>([])
  const [filter, setFilter] = useState('')
  const [playing, setPlaying] = useState(() => motionLevel() === 'full')
  const [removing, setRemoving] = useState<string[]>([])
  const [sharing, setSharing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const ready = useRef<{ id: string; file: File } | null>(null) // the last gif fetched for the share sheet

  useEffect(() => {
    let active = true
    api<Gif[]>(base).then(rows => { if (active) { setGifs(rows); setError('') } }, problem => { if (active) setError((problem as Error).message) })
    return () => { active = false }
  }, [base, attempt])

  // Motion turned off in the OS while the page is open stops the gifs.
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const stop = () => { if (media.matches) setPlaying(false) }
    media.addEventListener('change', stop)
    return () => media.removeEventListener('change', stop)
  }, [])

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
    const problem = tagProblem(tags)
    if (problem) { setTagError(problem); return }
    setPicked([]); setTagText(''); setSourceUrl(''); setFilter('')
    void upload(picked.map(file => ({ file, tags, sourceUrl: sourceUrl.trim() })))
  }

  const remove = async (gif: Gif) => {
    if (!await confirmAction(`Remove the gif ${describe(gif.tags)} from ${characterName}'s shelf?`, 'Remove gif')) return
    setRemoving(ids => [...ids, gif.id])
    try {
      await api(`${base}/${gif.id}`, 'DELETE')
      setGifs(rows => rows!.filter(row => row.id !== gif.id)); setError('')
      titleRef.current?.focus() // the pressed button is gone
    } catch (problem) { setError((problem as Error).message) }
    finally { setRemoving(ids => ids.filter(id => id !== gif.id)) }
  }

  // On a phone the share sheet can save to photos; elsewhere the link downloads by itself.
  const save = async (event: MouseEvent, gif: Gif) => {
    const name = `gif-${gif.id.slice(0, 8)}.gif`
    if (!window.matchMedia('(pointer: coarse)').matches || !navigator.canShare?.({ files: [new File([], name, { type: 'image/gif' })] })) return
    event.preventDefault()
    if (sharing) return
    setSharing(true); setError('')
    try {
      // A slow fetch can outlast the tap, so the file is kept: the next tap shares it with no wait.
      const file = ready.current?.id === gif.id ? ready.current.file : new File([await apiBlob(`${base}/${gif.id}/file`)], name, { type: 'image/gif' })
      ready.current = { id: gif.id, file }
      await navigator.share({ files: [file] })
    } catch (problem) {
      const { name: kind, message } = problem as Error
      if (kind !== 'AbortError') setError(kind === 'NotAllowedError' ? 'The gif is ready. Choose it again to share it.' : message)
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
          <div className="rd-gif-actions">
          {gif.sourceUrl && <a className="text-button" href={gif.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open the source">Source</a>}
          <button type="button" className="text-button" aria-label={`Remove gif, ${describe(gif.tags)}`} disabled={removing.includes(gif.id)} onClick={() => void remove(gif)}>Remove gif</button>
          </div>
        </li>)}
      </ul>}

      {failed.map((item, i) => <div key={i} className="rd-gifs-failed" role="alert">
        <span>{item.file.name} was not added. {item.message}</span>
        {!item.final && <button type="button" className="secondary-button" disabled={!!progress} onClick={() => { setFailed(rows => rows.filter(row => row !== item)); void upload([item]) }}>Try again</button>}
        <button type="button" className="secondary-button" onClick={() => setFailed(rows => rows.filter(row => row !== item))}>Dismiss</button>
      </div>)}
      {error && <p className="rd-gifs-failed" role="alert">{error}</p>}
      {error && !gifs && <button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>}
      {sharing && <p role="status">Getting the gif…</p>}
      {progress && <p role="status">{progress}</p>}

      {gifs && <>
        <input ref={fileRef} type="file" accept="image/gif" multiple hidden aria-label="Gif files" onChange={event => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          setPicked(files.filter(file => !fileProblem(file)))
          setFailed(rows => [...rows, ...files.filter(fileProblem).map(file => ({ file, tags: [], sourceUrl: '', message: fileProblem(file), final: true }))])
        }} />
        <button type="button" className={picked.length ? 'secondary-button' : undefined} disabled={!!progress} onClick={() => fileRef.current?.click()}>Add gifs</button>
        {picked.length > 0 && <form className="rd-gifs-form" onSubmit={submit}>
          <label>Tags<input value={tagText} onChange={event => { setTagText(event.target.value); setTagError('') }} aria-invalid={!!tagError} aria-describedby={tagError ? 'gif-tag-error' : undefined} list="gif-tags" placeholder="soft, angry" /></label>
          {tagError && <p id="gif-tag-error" className="rd-gifs-failed" role="alert">{tagError}</p>}
          <datalist id="gif-tags">{tags.filter(tag => !typedTags.includes(tag)).map(tag => <option key={tag} value={typed ? `${typed} ${tag}` : tag} />)}</datalist>
          <label>Source link (optional)<input type="url" maxLength={2000} pattern="https?://.+" value={sourceUrl} onChange={event => { setSourceUrl(event.target.value); setLinkError('') }} onFocus={() => setLinkError('')} onBlur={event => setLinkError(event.target.validity.valid ? '' : 'Start the link with https:// or http://.')} aria-invalid={!!linkError} aria-describedby={linkError ? 'gif-link-error' : undefined} placeholder="https://" /></label>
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
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      apiBlob(path).then(firstGifFrame).then(url => { if (active) setFrame(url) }).catch(() => undefined) // the tags stay
    }, { rootMargin: '200px' })
    observer.observe(ref.current!)
    return () => { active = false; observer.disconnect() }
  }, [path, still, frame])
  const src = still ? frame : `/api${path}`
  return <span ref={ref} className="rd-gif-frame">{src ? <img src={src} alt="" loading="lazy" /> : <span>{label || 'untagged'}</span>}</span>
}
