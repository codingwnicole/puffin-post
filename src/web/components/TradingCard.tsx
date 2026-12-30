import { useId, useState, type CSSProperties, type PointerEvent } from 'react'
import { blobToData, firstGifFrame } from '../lib/gif-frame'
import { downloadBlob, fileSlug } from '../lib/stats-card'
import { CARD_SYMBOLS, SYMBOL_FONT, type CardSymbol } from '../../shared/card-symbols'

// A collectible card for a character, drawn as plain SVG so the same markup is shown on the page
// and rasterised for the download (no foreignObject, no dependencies). The card is a small keepsake:
// everything longer about the character lives on their mini site.
// Palettes adapted from the Character Card Studio brief; per-theme ornament art was left out.

/** Only theme, nickname, quote, song, artist and symbol are drawn. The rest was written on older cards: it is kept, and offered to the mini site. */
export type CardProfile = { theme: ThemeId; nickname: string; age: string; birthdate: string; quote: string; song: string; artist: string; favoriteColor: string; facts: string[]; likes: string; dislikes: string; notes: string; playlistUrl: string; boardUrl: string; tracklist: string[]; symbol?: CardSymbol }
export type CardStats = { total: number; mine: number; theirs: number; rps: string[] }
type Theme = { label: string; group: string; font: string; sans: string; corner: number; ink: string; sub: string; accent: string; stroke: string; panel: [string, string]; bg: [string, string, string]; foil: string[] }

export const THEMES = {
  holo: { label: 'Holo Noir', group: 'Modern', font: 'Georgia,serif', sans: 'Arial,sans-serif', corner: 12, ink: '#fff0f5', sub: '#e3bfd3', accent: '#e5b5cf', stroke: '#c99abc', panel: ['#402537', '#19121f'], bg: ['#26172b', '#0e0c16', '#382333'], foil: ['#f9c9d3', '#bd99fb', '#fff2d8', '#93b5e1', '#d990c4'] },
  vamp: { label: 'Vamp Romantic', group: 'Dark / Romantic', font: 'Georgia,serif', sans: 'Arial,sans-serif', corner: 3, ink: '#fff1e6', sub: '#d9a8a8', accent: '#e1ad84', stroke: '#b17a64', panel: ['#47141f', '#17090f'], bg: ['#2b0812', '#0d0509', '#33101a'], foil: ['#d7b181', '#7e3438', '#f8dfab', '#541720', '#ffe1b4'] },
  poet: { label: 'Poetcore', group: 'Editorial', font: 'Palatino Linotype,Book Antiqua,Georgia,serif', sans: 'Arial,sans-serif', corner: 2, ink: '#30251f', sub: '#735d4c', accent: '#82543e', stroke: '#9a7559', panel: ['#f3e3c9', '#ead5b2'], bg: ['#f5e7cf', '#d9bd91', '#f6e9d5'], foil: ['#c39d62', '#e8cb92', '#a77447', '#faefcf', '#b48a58'] },
  coquette: { label: 'Coquette', group: 'Romantic', font: 'Georgia,serif', sans: 'Arial,sans-serif', corner: 18, ink: '#542e42', sub: '#945c78', accent: '#b75c8d', stroke: '#cf80a5', panel: ['#fbe5ee', '#f4c4d9'], bg: ['#fff0f5', '#efc0d5', '#fff7f9'], foil: ['#f9d2e5', '#fff7f8', '#d69bbc', '#eab4cd', '#df9bbf'] },
  cyber: { label: 'Y2K Chrome', group: 'Modern', font: 'Arial,sans-serif', sans: 'Arial,sans-serif', corner: 1, ink: '#ebfff9', sub: '#8beed8', accent: '#44f5d2', stroke: '#35b4c7', panel: ['#083644', '#06101d'], bg: ['#08132d', '#070810', '#1e0c38'], foil: ['#e1fbff', '#6ee8ff', '#c0b0ff', '#49ffdf', '#8454ea'] },
  whimsy: { label: 'Whimsigoth', group: 'Fantasy', font: 'Palatino Linotype,Georgia,serif', sans: 'Arial,sans-serif', corner: 8, ink: '#ffedcf', sub: '#dac1c3', accent: '#e6be7e', stroke: '#aa899e', panel: ['#3f284b', '#1b142b'], bg: ['#261835', '#12101c', '#422745'], foil: ['#edd5a5', '#8d6aa8', '#f9ead8', '#cc9dbf', '#dcb983'] },
  ice: { label: 'Cool Blue', group: 'Modern', font: 'Arial,sans-serif', sans: 'Arial,sans-serif', corner: 14, ink: '#193c59', sub: '#527890', accent: '#447ca5', stroke: '#81b4d0', panel: ['#ecf9ff', '#c5e6f5'], bg: ['#eaf9ff', '#c0e2ef', '#f9ffff'], foil: ['#86b9d6', '#fafdff', '#aed4ea', '#70a4d0', '#e0f4ff'] },
  wild: { label: 'Wilderkind', group: 'Nature', font: 'Palatino Linotype,Georgia,serif', sans: 'Arial,sans-serif', corner: 8, ink: '#35422e', sub: '#687b55', accent: '#6f854a', stroke: '#82956c', panel: ['#f2efdc', '#d8e2c7'], bg: ['#f3f2df', '#cfd9bc', '#faf5e8'], foil: ['#7b956f', '#e5d4a9', '#b0c3a5', '#7ca7a0', '#fff5dc'] },
  crime: { label: 'Casefile Noir', group: 'Dark / Gritty', font: 'Arial,sans-serif', sans: 'Arial,sans-serif', corner: 4, ink: '#e6e1d6', sub: '#aca69c', accent: '#a96055', stroke: '#666a72', panel: ['#24292f', '#0f1116'], bg: ['#1a1d22', '#0c0d11', '#252930'], foil: ['#cbc5b9', '#4d5158', '#83685b', '#dfd8c8', '#5e646c'] },
  deco: { label: 'Neo Deco', group: 'Editorial', font: 'Georgia,serif', sans: 'Arial,sans-serif', corner: 0, ink: '#fff3dc', sub: '#dbcb9c', accent: '#d6b870', stroke: '#b5a16d', panel: ['#17453f', '#091f22'], bg: ['#0a2e2b', '#071516', '#153a35'], foil: ['#f3d6a0', '#59867a', '#f1e1b3', '#a38246', '#ffe4a4'] },
} satisfies Record<string, Theme>
export type ThemeId = keyof typeof THEMES

export const emptyCard = (): CardProfile => ({ theme: 'holo', nickname: '', age: '', birthdate: '', quote: '', song: '', artist: '', favoriteColor: '#b07a9e', facts: ['', '', '', '', ''], likes: '', dislikes: '', notes: '', playlistUrl: '', boardUrl: '', tracklist: [], symbol: 'none' })

/** Keeps cards made before newer fields existed usable everywhere they render. */
export function normalizeCard(value: Partial<CardProfile> | null | undefined): CardProfile {
  const card = { ...emptyCard(), ...value }
  return { ...card, facts: Array.isArray(value?.facts) ? value.facts.slice(0, 5).map(fact => String(fact ?? '')) : emptyCard().facts, tracklist: Array.isArray(value?.tracklist) ? value.tracklist.map(track => String(track ?? '')) : [] }
}

// ponytail: char-count heuristic, upgrade to measureText when SVG is in a DOM
function fitSize(text: string, maxChars: number, maxFont: number, minFont: number): number {
  const ratio = Math.min(1, maxChars / Math.max(1, text.length))
  return Math.max(minFont, Math.round(maxFont * ratio))
}

/** Greedy word wrap by character count; the last line gets an ellipsis when text is cut. */
export function wrap(text: string, width: number, lines: number) {
  const out: string[] = []; let line = ''
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + word).trim().length <= width) { line = (line + ' ' + word).trim(); continue }
    if (line) out.push(line)
    line = word.slice(0, width)
    if (out.length === lines) break
  }
  if (line && out.length < lines) out.push(line)
  if (out.length === lines && out.join(' ').length < text.trim().length) out[lines - 1] = out[lines - 1].slice(0, width - 1) + '…'
  return out
}

export function Side({ side, name, profile, stats, portrait, uid, color, link }: { side: 'front' | 'back'; name: string; color?: string | null; profile: CardProfile; /** Left out when the writer keeps the counts to themselves. */ stats?: CardStats; portrait: string | null; uid: string; /** The address of their public page. */ link?: string | null }) {
  const t: Theme = THEMES[profile.theme] ?? THEMES.holo
  const id = (key: string) => `${uid}-${side}-${key}`
  const label = { fill: t.sub, fontFamily: t.sans, fontSize: 14, letterSpacing: 2 } as const
  const body = { fill: t.ink, fontFamily: t.sans }
  const box = (y: number, h: number, extra?: object) => <rect x={40} y={y} width={560} height={h} rx={Math.min(t.corner, 14)} fill={`url(#${id('panel')})`} stroke={t.stroke} strokeOpacity={.7} filter={`url(#${id('shadow')})`} {...extra} />
  // The writer's chosen symbol (none by default) sits beside the name and in the footer.
  const glyph: string = CARD_SYMBOLS[profile.symbol ?? 'none']?.glyph ?? ''
  const symbolText = (x: number, y: number, size: number) => <text x={x} y={y} textAnchor="middle" fill={t.accent} fontFamily={SYMBOL_FONT} fontSize={size} data-symbol>{glyph}</text>
  const initials = name.split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2).toUpperCase() || '?'
  const display = profile.nickname || name
  // The front fills from the bottom up. Rows the writer left empty are not drawn, and the portrait takes their space.
  const song = [profile.song.trim(), profile.artist.trim()].filter(Boolean).join(' - ')
  const songY = song ? 756 : 824, quoteY = profile.quote ? songY - 132 : songY, nameY = quoteY - 82, portraitH = nameY - 90
  // The back: counts, then the RPs under them.
  const rps = stats?.rps.length ? wrap(stats.rps.join(' · '), 40, 5) : [], countsH = rps.length ? 480 : 700
  return <svg viewBox="0 0 640 860" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`${name}'s card, ${side}`} data-side={side}>
    <defs>
      <linearGradient id={id('bg')} x1="0" y1="0" x2="1" y2="1">{t.bg.map((c, i) => <stop key={i} offset={i / 2} stopColor={c} />)}</linearGradient>
      <linearGradient id={id('foil')} x1="0" y1="0" x2="1" y2="1">{t.foil.map((c, i) => <stop key={i} offset={i / (t.foil.length - 1)} stopColor={c} />)}</linearGradient>
      <linearGradient id={id('panel')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.panel[0]} stopOpacity={.92} /><stop offset="1" stopColor={t.panel[1]} stopOpacity={.92} /></linearGradient>
      {color && <linearGradient id={id('shade')} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor="#fff" stopOpacity={.22} /><stop offset=".4" stopColor="#fff" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={.38} /></linearGradient>}
      <filter id={id('shadow')}><feDropShadow dx="0" dy="2" stdDeviation="4" floodColor={t.panel[1]} floodOpacity=".4" /></filter>
      {side === 'front' && <clipPath id={id('portrait')}><rect x={40} y={70} width={560} height={portraitH} rx={Math.min(t.corner * 2, 40)} /></clipPath>}
    </defs>
    <rect x={6} y={6} width={628} height={848} rx={t.corner + 14} fill={`url(#${id('bg')})`} stroke={`url(#${id('foil')})`} strokeWidth={10} />
    <rect x={20} y={20} width={600} height={820} rx={t.corner + 6} fill="none" stroke={t.stroke} strokeOpacity={.55} />
    <text x={44} y={50} {...label}>{side === 'front' ? 'CHARACTER CARD ///' : stats ? 'THREAD STATS ///' : 'CHARACTER CARD ///'}</text>
    <text x={596} y={50} textAnchor="end" {...label}>RP THREAD BUDDY</text>
    {side === 'front' ? <>
      <g clipPath={`url(#${id('portrait')})`}>
        <rect x={40} y={70} width={560} height={portraitH} fill={`url(#${id('panel')})`} />
        {!portrait && color && <><rect x={40} y={70} width={560} height={portraitH} fill={color} /><rect x={40} y={70} width={560} height={portraitH} fill={`url(#${id('shade')})`} /></>}
        {portrait ? <image href={portrait} x={40} y={70} width={560} height={portraitH} preserveAspectRatio="xMidYMid slice" /> : <text x={320} y={110 + portraitH / 2} textAnchor="middle" fill={color ? '#fff' : t.accent} fontFamily={t.font} fontSize={portraitH / 3.6}>{initials}</text>}
      </g>
      <rect x={40} y={70} width={560} height={portraitH} rx={Math.min(t.corner * 2, 40)} fill="none" stroke={`url(#${id('foil')})`} strokeWidth={3} />
      {box(nameY, 70, { stroke: `url(#${id('foil')})`, strokeOpacity: 1, strokeWidth: 2 })}
      {glyph && symbolText(74, nameY + 48, 30)}
      <text x={glyph ? 104 : 62} y={nameY + 48} fill={t.ink} fontFamily={t.font} fontSize={fitSize(display, 16, 40, 22)}>{display.slice(0, 34)}</text>
      {profile.quote && <>{box(quoteY, 120)}<text x={56} y={quoteY + 34} fill={t.accent} fontFamily={t.font} fontSize={34}>"</text>
      {(() => { const q = profile.quote; const fs = fitSize(q, 60, 27, 18); const lh = Math.round(fs * 1.3); const lines = wrap(q, Math.round(46 * 22 / fs), 4); const start = quoteY + 60 + Math.round(fs / 3) - (lines.length - 1) * lh / 2; return lines.map((line, i) => <text key={i} x={320} y={start + i * lh} textAnchor="middle" {...body} fontStyle="italic" fontSize={fs}>{line}</text>) })()}</>}
      {song && <>{box(songY, 56)}<circle cx={70} cy={songY + 28} r={15} fill="none" stroke={t.ink} strokeWidth={2} /><path d={`M65 ${songY + 20}l13 8-13 8z`} fill={t.ink} />
      <text x={98} y={songY + 22} {...label}>THEME SONG</text>{(() => { const line = wrap(song, 40, 1)[0] ?? ''; return <text x={98} y={songY + 44} {...body} fontSize={fitSize(line, 40, 19, 15)}>{line}</text> })()}
      {Array.from({ length: 22 }, (_, i) => { const h = 6 + ((i * 7) % 11) * 2; return <rect key={i} x={460 + i * 6} y={songY + 28 - h / 2} width={3} height={h} fill={t.sub} opacity={.8} /> })}</>}
    </> : <>
      {box(70, stats ? countsH : 700)}
      {stats ? ([['THREADS', stats.total], ['MY TURN', stats.mine], ['THEIR TURN', stats.theirs]] as const).map(([what, value], i) => { const row = countsH / 3, top = 70 + i * row; return <g key={what}>
        {i > 0 && <><path d={`M110 ${top}H296M344 ${top}H530`} stroke={t.accent} strokeOpacity={.55} /><path d={`M320 ${top - 5}L325 ${top}L320 ${top + 5}L315 ${top}Z`} fill={t.accent} /></>}
        <text x={320} y={top + row / 2 + 18} textAnchor="middle" fill={t.ink} fontFamily={t.font} fontSize={88}>{value}</text><text x={320} y={top + row / 2 + 50} textAnchor="middle" {...label}>{what}</text></g> })
        : <>{glyph && symbolText(320, 340, 64)}<text x={320} y={436} textAnchor="middle" fill={t.ink} fontFamily={t.font} fontSize={fitSize(display, 16, 56, 26)}>{display.slice(0, 34)}</text></>}
      {rps.length > 0 && <>{box(570, 200)}<text x={60} y={600} {...label}>WRITES IN</text>
        {rps.map((line, i) => <text key={i} x={320} y={678 - (rps.length - 1) * 15 + i * 30} textAnchor="middle" fill={t.accent} fontFamily={t.font} fontStyle="italic" fontSize={24}>{line}</text>)}</>}
      {link && <text x={320} y={811} textAnchor="middle" {...body} fontSize={18} data-link>{link.replace(/^https?:\/\//u, '')}</text>}
    </>}
  </svg>
}

export default function TradingCard({ name, profile, stats, portrait, color, link }: { name: string; color?: string | null; profile: CardProfile; stats: CardStats; portrait: string | null; link?: string | null }) {
  const [flipped, setFlipped] = useState(false)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  // Pointer effects write CSS variables directly to keep the tilt shadow in sync without re-rendering.
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return
    const box = event.currentTarget.getBoundingClientRect(), x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height
    event.currentTarget.style.setProperty('--rx', `${(0.5 - y) * 14}deg`); event.currentTarget.style.setProperty('--ry', `${(x - 0.5) * 18}deg`)
    event.currentTarget.style.setProperty('--mx', `${x * 100}%`); event.currentTarget.style.setProperty('--my', `${y * 100}%`)
    event.currentTarget.style.setProperty('--shadow-x', `${(0.5 - x) * 26}px`); event.currentTarget.style.setProperty('--shadow-y', `${18 + y * 12}px`)
  }
  const leave = (event: PointerEvent<HTMLDivElement>) => { for (const key of ['--rx', '--ry', '--mx', '--my', '--shadow-x', '--shadow-y']) event.currentTarget.style.removeProperty(key) }
  const face = (side: 'front' | 'back') => <Side side={side} name={name} profile={profile} stats={stats} portrait={side === 'front' ? portrait : null} uid={uid} color={color} link={link} />
  return <div className="tcard" data-theme-id={profile.theme} data-flipped={flipped || undefined} onPointerMove={move} onPointerLeave={leave} style={{ '--card-glow': THEMES[profile.theme]?.accent, '--card-foil': THEMES[profile.theme]?.foil[1] } as CSSProperties}>
    <button type="button" className="tcard-inner" aria-pressed={flipped} aria-label={`Flip ${name}'s card to the ${flipped ? 'front' : 'back'}`} onClick={() => setFlipped(current => !current)}>
      <span className="tcard-flip">
      <span className="tcard-face tcard-front">{face('front')}</span>
      <span className="tcard-face tcard-back">{face('back')}</span>
      </span>
    </button>
  </div>
}

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not draw the card')); img.src = url })
/** Rasterises one card side with the given portrait (a data URL, or null for none) onto a canvas. */
async function drawSide(context: CanvasRenderingContext2D, svg: SVGSVGElement, portrait: string | null, x: number, width: number, height: number) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(width)); clone.setAttribute('height', String(height))
  for (const image of Array.from(clone.querySelectorAll('image'))) { if (portrait) image.setAttribute('href', portrait); else image.remove() }
  // The app allows data: images but deliberately blocks blob: image sources.
  // Keep rasterisation compatible with that policy, including share-preview generation.
  const url = await blobToData(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }))
  context.drawImage(await loadImage(url), x, 0, width, height)
}

const save = (blob: Blob, name: string, ext: string) => downloadBlob(blob, fileSlug(name, 'character') + '-rp-thread-buddy-card.' + ext)

/** Downloads the front and back side by side, whichever way the card is turned. Returns which format was saved. */
export async function downloadCard(cardElement: Element, name: string): Promise<'gif' | 'png' | 'png-no-gif-support'> {
  const svgs = Array.from(cardElement.querySelectorAll<SVGSVGElement>('.tcard-face > svg'))
  if (svgs.length < 2) throw new Error('Could not prepare the card')
  const front = svgs.find(svg => svg.dataset.side === 'front'), back = svgs.find(svg => svg.dataset.side === 'back')
  if (!front || !back) throw new Error('Could not prepare the card')
  const portraitHref = front.querySelector('image')?.getAttribute('href')
  const portrait = portraitHref ? await fetch(portraitHref).then(r => r.ok ? r.blob() : null) : null
  const isGif = portrait?.type === 'image/gif'
  if (isGif && 'ImageDecoder' in window) { save(await animatedCard([front, back], portrait!), name, 'gif'); return 'gif' }
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d')
  if (!context) throw new Error('Could not prepare the card')
  const data = portrait ? await blobToData(portrait) : null
  const panels = [front, back]
  const SIDE = 1280, GAP = 80
  canvas.width = panels.length * SIDE + (panels.length - 1) * GAP; canvas.height = 1720
  for (const [i, svg] of panels.entries()) await drawSide(context, svg, svg === front ? data : null, i * (SIDE + GAP), SIDE, 1720)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not export the card')
  save(blob, name, 'png'); return isGif ? 'png-no-gif-support' : 'png'
}

/** Renders the card front+back side by side as a 1320×860 PNG Blob (static, first frame only). */
export async function cardPreviewBlob(cardElement: Element): Promise<Blob> {
  const svgs = Array.from(cardElement.querySelectorAll<SVGSVGElement>('.tcard-face > svg'))
  if (svgs.length < 2) throw new Error('Could not prepare the card')
  const front = svgs.find(svg => svg.dataset.side === 'front'), back = svgs.find(svg => svg.dataset.side === 'back')
  if (!front || !back) throw new Error('Could not prepare the card')
  const portraitHref = front.querySelector('image')?.getAttribute('href')
  const portrait = portraitHref ? await fetch(portraitHref).then(r => r.ok ? r.blob() : null) : null
  const data = portrait ? (portrait.type === 'image/gif' && 'ImageDecoder' in window ? await firstGifFrame(portrait) : await blobToData(portrait)) : null
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d')
  if (!context) throw new Error('Could not prepare the card')
  canvas.width = 1320; canvas.height = 860
  await drawSide(context, front, data, 0, 640, 860)
  // This picture is kept and shown with the link, which can change later, so the address isn't drawn on it.
  const plain = back.cloneNode(true) as SVGSVGElement; plain.querySelector('[data-link]')?.remove()
  await drawSide(context, plain, null, 680, 640, 860)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not export the card')
  return blob
}

// Complete frames avoid disposal bugs. A shared palette keeps the card's gradients stable across
// the animation, while 60 samples preserve a portrait GIF's motion.
const MAX_FRAMES = 60

/** Every GIF frame is a complete card. Transparent delta frames are smaller, but browser decoders
 * do not agree on how to dispose them when the GIF loops, which made the front flash or "flip". */
async function animatedCard(svgs: SVGSVGElement[], gif: Blob) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const decoder = new ImageDecoder({ data: await gif.arrayBuffer(), type: 'image/gif' })
  await decoder.tracks.ready
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1, step = Math.ceil(count / MAX_FRAMES)
  const SIDE = 640, H = 860, GAP = 40, W = svgs.length * SIDE + (svgs.length - 1) * GAP
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })
  const still = document.createElement('canvas'), stillContext = still.getContext('2d')
  if (!context || !stillContext) throw new Error('Could not prepare the card')
  canvas.width = W; canvas.height = H
  // 1. Decode the portrait frames (grouped down to MAX_FRAMES) as PNG data URLs.
  const frames: { data: string; delay: number }[] = []
  try {
    for (let start = 0; start < count; start += step) {
      let delay = 0, data = ''
      for (let i = start; i < Math.min(count, start + step); i++) {
        const { image } = await decoder.decode({ frameIndex: i })
        delay += (image.duration ?? 100_000) / 1000
        if (i === start) { still.width = image.displayWidth; still.height = image.displayHeight; stillContext.drawImage(image, 0, 0); data = still.toDataURL('image/png') }
        image.close()
      }
      frames.push({ data, delay })
    }
  } finally { decoder.close() }
  // Paint every panel on every frame, so each frame is independently correct at loop points.
  const render = async (frame: string) => {
    context.clearRect(0, 0, W, H)
    for (const [i, svg] of svgs.entries()) await drawSide(context, svg, i ? null : frame, i * (SIDE + GAP), SIDE, H)
    return context.getImageData(0, 0, W, H).data
  }
  // 2. One palette for the whole GIF (a per-frame palette made the card shimmer), built from samples
  //    of EVERY frame. Building it from frame 1 alone painted later frames in the wrong colors.
  const stride = 4 * frames.length, samples: number[] = []
  for (const frame of frames) {
    const rgba = await render(frame.data)
    for (let p = 0; p < rgba.length; p += 4 * stride) if (rgba[p + 3] >= 128) samples.push(rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3])
  }
  const colorPalette = quantize(new Uint8ClampedArray(samples.length ? samples : [0, 0, 0, 255]), 255)
  const transparentIndex = colorPalette.length
  // 3. Encode. Keep the gap and rounded outside corners truly transparent; visible pixels get all
  //    255 palette colors. Every frame is complete, not a brittle transparent delta.
  const encoder = GIFEncoder()
  for (const [n, frame] of frames.entries()) {
    const rgba = await render(frame.data)
    const opaqueOffsets: number[] = []
    for (let p = 0; p < rgba.length; p += 4) if (rgba[p + 3] >= 128) opaqueOffsets.push(p)
    const opaque = new Uint8ClampedArray(Math.max(1, opaqueOffsets.length) * 4)
    opaqueOffsets.forEach((p, i) => opaque.set(rgba.subarray(p, p + 4), i * 4))
    const index = new Uint8Array(W * H).fill(transparentIndex)
    const mapped = applyPalette(opaque, colorPalette)
    opaqueOffsets.forEach((p, i) => { index[p / 4] = mapped[i] })
    encoder.writeFrame(index, W, H, { palette: n === 0 ? [...colorPalette, [0, 0, 0]] : undefined, delay: Math.max(20, frame.delay), dispose: 1, transparent: true, transparentIndex, ...(n ? {} : { repeat: 0 }) })
  }
  encoder.finish()
  return new Blob([encoder.bytes()], { type: 'image/gif' })
}
