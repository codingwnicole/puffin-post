import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

export type Picked = { page: string } | { piece: string } | 'top' | 'empty'
type Box = { top: number; left: number; width: number; height: number }

const BLANK = '<!DOCTYPE html><html lang="en"><head><title>Preview</title></head><body></body></html>'
const boxOf = ({ top, left, width, height }: DOMRect): Box => ({ top, left, width, height })
const target = (doc: Document, id: string) => id === 'top' ? doc.querySelector('.top') : doc.getElementById(`piece-${id}`)

/** The real page, drawn as the writer types. A click on it is handed to the editor; nothing in it can run or lead away.
 *  The clicks land on a sheet over the frame, not on listeners inside it: Safari refuses to run those in a frame without scripts.
 *  Everything here works on the frame's own document, which React does not render. */
export default function SitePreview({ html, phone, selected, onPick }: { html: string; phone: boolean; selected: string; onPick: (picked: Picked) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null), frameRef = useRef<HTMLIFrameElement>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [height, setHeight] = useState(0)
  const [loaded, setLoaded] = useState(0)
  const [chosen, setChosen] = useState<Box & { at: number } | null>(null) // at: the page width it was measured in
  const [hover, setHover] = useState<Box | null>(null)
  // A computer page needs about 900px for its box; less room shows it smaller, not rearranged.
  const width = phone ? Math.min(375, room.width) : Math.max(900, room.width), scale = room.width ? Math.min(1, room.width / width) : 1

  useLayoutEffect(() => {
    const scroller = scrollRef.current!
    const watch = new ResizeObserver(() => setRoom({ width: scroller.clientWidth, height: scroller.clientHeight }))
    watch.observe(scroller)
    return () => watch.disconnect()
  }, [])

  const measure = useCallback(() => {
    const doc = frameRef.current?.contentDocument
    if (!doc?.body) return
    setHeight(Math.ceil(doc.body.getBoundingClientRect().height))
    const element = selected && target(doc, selected)
    setChosen(element ? { ...boxOf(element.getBoundingClientRect()), at: frameRef.current!.offsetWidth } : null)
    setHover(null)
  }, [selected])

  // Swaps the page in place. Loading it anew for every letter would flash and lose the scroll position.
  useLayoutEffect(() => {
    const doc = frameRef.current?.contentDocument
    if (!doc?.body || !loaded) return
    const next = new DOMParser().parseFromString(html, 'text/html')
    if (doc.head.innerHTML !== next.head.innerHTML) doc.head.replaceWith(doc.adoptNode(next.head))
    doc.body.replaceWith(doc.adoptNode(next.body))
    for (const link of doc.querySelectorAll('a')) { link.dataset.page = link.getAttribute('href')?.replace('#', ''); link.removeAttribute('href') }
    void doc.fonts.ready.then(measure)
  }, [html, loaded, measure])

  useLayoutEffect(() => {
    const doc = frameRef.current?.contentDocument
    if (!doc?.body || !loaded) return
    doc.body.style.minHeight = `${room.height / scale}px` // its own 100vh would follow the frame, which follows it
    // What is being edited shouldn't be folded away.
    if (selected && selected !== 'top') for (const fold of target(doc, selected)?.querySelectorAll('details') ?? []) fold.open = true
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(doc.body)
    return () => watch.disconnect()
  }, [html, loaded, measure, selected, room.height, scale])

  // A piece picked in the panel comes into view.
  const seen = useRef('')
  useEffect(() => {
    const scroller = scrollRef.current!
    if (!selected) seen.current = ''
    const now = `${selected} ${width}` // once for each piece, and again when the page is laid out anew
    if (!chosen || chosen.at !== width || seen.current === now || !scroller.clientHeight) return
    seen.current = now
    const top = chosen.top * scale
    if (top < scroller.scrollTop || top + 80 > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top - 24
  }, [chosen, selected, scale, width])

  const under = (event: { clientX: number; clientY: number; currentTarget: Element }) => {
    const sheet = event.currentTarget.getBoundingClientRect()
    return frameRef.current?.contentDocument?.elementFromPoint((event.clientX - sheet.left) / scale, (event.clientY - sheet.top) / scale) ?? null
  }
  const parts = '.menu a,.family a,.enter a,.more>summary,.piece,.top,.banner'
  const point = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    const box = under(event)?.closest(parts)?.getBoundingClientRect()
    setHover(box ? boxOf(box) : null)
  }
  const pick = (at: Element | null) => {
    const hit = at?.closest<HTMLElement>(parts), menu = hit?.matches('summary') ? hit.parentElement as HTMLDetailsElement : null
    for (const open of frameRef.current?.contentDocument?.querySelectorAll<HTMLDetailsElement>('.more[open]') ?? []) if (open !== menu) open.open = false
    if (menu) menu.open = !menu.open
    else if (hit?.dataset.page) onPick({ page: hit.dataset.page })
    else if (hit?.matches('.piece')) onPick(hit.id ? { piece: hit.id.replace('piece-', '') } : 'empty')
    else if (hit) onPick('top')
  }

  return <div className="rd-site-scroll" ref={scrollRef}>
    <div className="rd-site-stage" style={{ width: width * scale, height: height * scale }}>
      <div style={{ width, height, transform: `scale(${scale})` }}>
        <iframe ref={frameRef} title="Preview" sandbox="allow-same-origin" srcDoc={BLANK} onLoad={() => setLoaded(count => count + 1)} />
        {hover && <i className="rd-site-hover" style={hover} />}
        {chosen && <i className="rd-site-chosen" style={{ top: chosen.top, left: chosen.left, width: chosen.width, height: chosen.height }} />}
        <div className="rd-site-sheet" aria-hidden="true" data-over={hover ? '' : undefined} onPointerMove={point} onPointerLeave={() => setHover(null)} onClick={event => pick(under(event))} />
      </div>
    </div>
  </div>
}

/** A small still of a page, for choosing between looks. It is the real page, so it can't promise something else. */
export const SitePicture = ({ html }: { html: string }) =>
  <span className="rd-site-picture" aria-hidden="true"><iframe title="Sample" sandbox="allow-same-origin" srcDoc={html} loading="lazy" tabIndex={-1} inert /></span>
