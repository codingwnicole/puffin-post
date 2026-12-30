import { useMemo, type ReactNode } from 'react'
import { newBlock, siteSchema, SITE_FRAMES, SITE_LAYOUTS, SITE_LETTERING, SITE_LOOKS, SITE_PATTERNS, SITE_STICKERS, SITE_WORLDS, type CharacterSite, type SiteLook as Look } from '../../shared/character-site'
import { renderSite, resolveStyle, type SiteInput } from '../../shared/site-page'
import { WORLDS } from '../../shared/site-worlds'
import { confirmAction } from '../lib/confirm'
import { Fold, SelectField } from './SiteFields'
import { SitePicture } from './SitePreview'

type Style = CharacterSite['style']
export const LOOK_NAMES: Record<Look, [name: string, feel: string]> = {
  plain: ['Create your own', 'Start plain and choose every part'],
  sugar: ['Sugar shop', 'Pink gingham and bubble letters'], scrapbook: ['Scrapbook', 'Brown paper, taped notes'],
  computer: ['Old computer', 'Windows and pixel letters'], starlight: ['Starlight', 'Night sky with gold trim'],
  cottage: ['Cottage', 'Sage, cream and cross-stitch'], velvet: ['Velvet', 'Dark red and gilt'],
  spellbook: ['Spellbook', 'Parchment on dark leather'], starship: ['Starship', 'Glowing panels, deep blue'],
  parlour: ['Parlour', 'Striped wallpaper, calling cards'], casefile: ['Case file', 'Folders and typewriter'],
}
const PATTERNS: Record<typeof SITE_PATTERNS[number], string> = { none: 'None', gingham: 'Gingham', dots: 'Dots', stars: 'Stars', hearts: 'Hearts', checks: 'Checks', stripes: 'Stripes', diamonds: 'Diamonds', grid: 'Grid', doodles: 'Doodles', knotwork: 'Knotwork', circuits: 'Circuits', wood: 'Wood' }
const FRAMES: Record<typeof SITE_FRAMES[number], string> = {
  plain: 'Simple', scallop: 'Scalloped', taped: 'Taped paper', window: 'Computer window', goldline: 'Gold line', stitch: 'Cross-stitch',
  gilt: 'Gilt', parchment: 'Parchment', panel: 'Ship panel', callingcard: 'Calling card', folder: 'Folder',
}
const LAYOUT_NAMES: Record<typeof SITE_LAYOUTS[number], string> = { side: 'Portrait at the side', banner: 'Wide picture on top', window: 'Boxes with title bars' }
const LETTERS: Record<typeof SITE_LETTERING[number], string> = {
  plain: 'Plain', 'cherry-bomb-one': 'Bubble', caveat: 'Handwriting', 'pixelify-sans': 'Pixel', macondo: 'Fortune teller', 'emilys-candy': 'Storybook',
  almendra: 'Old book', 'uncial-antiqua': 'Medieval', orbitron: 'Console', 'im-fell-english': 'Printed page', 'cutive-mono': 'Typewriter',
}
const COLOURS = [['paper', 'Background'], ['sheet', 'Box'], ['accent', 'Accent'], ['patternColor', 'Pattern']] as const
// Data like the looks themselves (DESIGN.md, "Character mini sites"): colours for the writer's page, not for the app.
const SETS: [name: string, paper: string, sheet: string, accent: string, patternColor: string][] = [
  ['Pastel pink', '#FBDDE3', '#FFF8F9', '#B0476A', '#F5C3CE'], ['Sage', '#C5D0BC', '#F7F9F3', '#4C6547', '#B2C0A7'],
  ['Lilac blue', '#CFD6F0', '#F8F9FF', '#5059A0', '#BBC4E8'], ['Butter yellow', '#FBEDB5', '#FFFDF3', '#85600F', '#F3DE8E'],
  ['Cream', '#EFE4D0', '#FFFCF5', '#7E5A3C', '#E1D2B7'], ['Soft grey', '#D3D3D6', '#F6F6F7', '#4F4F58', '#C2C2C7'],
]
const ANGLES = [['180', 'Top to bottom'], ['0', 'Bottom to top'], ['90', 'Left to right'], ['135', 'Corner to corner, down'], ['45', 'Corner to corner, up']] as const

const fill = (block: ReturnType<typeof newBlock>, value: object) => ({ ...block, ...value })
/** The writer's character on a page with a little on it, so a look can be judged before anything is written. */
function useSample(input: SiteInput) {
  return useMemo(() => {
    const pages = [
      { id: 'sample', name: 'home', blocks: [fill(newBlock('facts', 'other'), { rows: [{ label: 'Name', value: input.name }, { label: 'Known for', value: '. . .' }] }), fill(newBlock('note', 'other'), { title: 'About', text: 'A few words about them.' })] },
      { id: 'more01', name: 'more', blocks: [fill(newBlock('note', 'other'), { text: '. . .' })] },
    ]
    return (look: Look, style: Partial<Style> = {}) => renderSite({ ...input, hint: undefined, pageId: 'sample', head: '', footer: '', profile: { ...input.profile, site: siteSchema.parse({ look, style, pages }) } })
  }, [input.name, input.portraitUrl]) // all a sample takes from the page; the rest changes with every letter
}

const ownParts = (style: Style) => Object.entries(style).some(([key, value]) => key !== 'paperAngle' && value !== null)

function LookChoices({ site, input, onPick }: { site: CharacterSite; input: SiteInput; onPick: (look: Look) => void }) {
  const sample = useSample(input)
  return <ul className="rd-site-looks">{[...SITE_LOOKS.slice(1), SITE_LOOKS[0]].map(look => <li key={look}>
    <button type="button" className="rd-site-choice" aria-pressed={site.look === look} onClick={() => onPick(look)}>
      <SitePicture html={sample(look)} /><strong>{LOOK_NAMES[look][0]}</strong><small>{LOOK_NAMES[look][1]}</small>
    </button>
  </li>)}</ul>
}

const WorldField = ({ site, onChange }: { site: CharacterSite; onChange: (site: CharacterSite) => void }) =>
  <SelectField label="Their world (optional)" value={site.world} options={SITE_WORLDS.map(world => [world, WORLDS[world].label] as const)} onChange={world => onChange({ ...site, world })}
    help="Only changes the words suggested for new pieces. Everything stays open to every world." />

/** The first thing a writer sees: choosing a look is all it takes to begin. */
export const PickLook = ({ site, input, onChange, onPick }: { site: CharacterSite; input: SiteInput; onChange: (site: CharacterSite) => void; onPick: (look: Look) => void }) =>
  <section className="rd-site-start" aria-labelledby="site-start">
    <h1 id="site-start" tabIndex={-1}>Pick a look for {input.name}</h1>
    <p>{site.pages.length ? 'Your pages are still here. Pick a look to bring them back.' : 'You can change it any time, and nobody sees the page until you publish it.'}</p>
    <LookChoices site={site} input={input} onPick={onPick} />
    <WorldField site={site} onChange={onChange} />
  </section>

/** Everything about how the site looks. A choice left alone keeps following the look. */
export default function SiteLook({ site, input, onChange, onSimple, onUnpublish }: { /** Missing while nothing is published. */ onUnpublish?: () => void; site: CharacterSite; input: SiteInput; onChange: (site: CharacterSite, group?: string) => void; onSimple: () => void }) {
  const sample = useSample(input), { style } = site, now = resolveStyle(site), look = site.look ?? 'plain'
  const set = (change: Partial<Style>, group?: string) => onChange({ ...site, style: { ...style, ...change } }, group)
  const back = (key: keyof Style, what: string) => style[key] !== null && <button type="button" className="text-button" aria-label={`Back to the look’s own ${what}`} onClick={() => set({ [key]: null })}>Back to the look’s own</button>

  async function pick(next: Look) {
    if (next === look && !ownParts(style)) return
    if (ownParts(style) && !await confirmAction(`Change to ${LOOK_NAMES[next][0]}? It replaces the colours, pattern, frame, layout and lettering you chose. Your pages and pieces stay.`, 'Change the look')) return
    onChange({ ...site, look: next, style: siteSchema.shape.style.parse(undefined) })
  }
  async function clear() {
    if (await confirmAction(`Undo every colour, pattern, frame, layout and lettering choice? The page goes back to how ${look === 'plain' ? 'a new one' : LOOK_NAMES[look][0]} looks. Your pages, pieces and stickers stay.`, 'Undo the choices')) onChange({ ...site, style: siteSchema.shape.style.parse(undefined) })
  }
  const choices = <K extends 'pattern' | 'frame' | 'lettering' | 'layout'>(key: K, what: string, names: Record<ReturnType<typeof resolveStyle>[K], string>, more?: ReactNode) => <Fold title={what[0].toUpperCase() + what.slice(1)} now={names[now[key]]}>{() => <>
    <fieldset className="rd-site-looks" aria-label={what}>{(Object.keys(names) as (keyof typeof names)[]).map(value => <label key={value} className="rd-site-choice">
      <input type="radio" name={`site-${key}`} checked={now[key] === value} onChange={() => set({ [key]: value })} />
      <SitePicture html={sample(look, { ...style, [key]: value })} /><strong>{names[value]}</strong>
    </label>)}</fieldset>
    {back(key, what)}
    {more}
  </>}</Fold>

  return <>
    <Fold title="Look" now={LOOK_NAMES[look][0]}>{() => <LookChoices site={site} input={input} onPick={next => void pick(next)} />}</Fold>
    {ownParts(style) && <button type="button" className="text-button" onClick={() => void clear()}>Undo every choice below</button>}
    <Fold title="Colours" start>{() => <>
      <h3>Ready-made sets</h3>
      <ul className="rd-site-sets">{SETS.map(([name, paper, sheet, accent, patternColor]) => <li key={name}>
        <button type="button" aria-pressed={now.paper === paper && now.sheet === sheet && now.accent === accent && !style.paperTo} className="rd-site-set" onClick={() => set({ paper, paperTo: null, sheet, accent, patternColor })}>
          <span aria-hidden="true">{[paper, sheet, accent].map(colour => <i key={colour} style={{ background: colour }} />)}</span>{name}
        </button>
      </li>)}</ul>
      <h3>Or mix your own</h3>
      <p className="field-help">The words always stay readable, whatever you choose.</p>
      {COLOURS.map(([key, name]) => <div key={key} className="rd-site-colour"><label><input type="color" value={now[key]} onChange={event => set({ [key]: event.target.value }, key)} />{name}</label>{back(key, `${name.toLowerCase()} colour`)}</div>)}
      <label className="rd-site-check"><input type="checkbox" checked={style.paperTo !== null} onChange={event => set({ paperTo: event.target.checked ? now.sheet : null })} />Add a second background colour</label>
      {style.paperTo && <>
        <div className="rd-site-colour"><label><input type="color" value={style.paperTo} onChange={event => set({ paperTo: event.target.value }, 'paperTo')} />Second background</label></div>
        <SelectField label="It goes" value={String(style.paperAngle) as typeof ANGLES[number][0]} options={ANGLES} onChange={angle => set({ paperAngle: Number(angle) as Style['paperAngle'] })} />
      </>}
    </>}</Fold>
    {choices('pattern', 'background pattern', PATTERNS)}
    {choices('frame', 'frame', FRAMES, now.frame !== 'plain' && <>
      <label className="rd-site-check"><input type="checkbox" checked={now.trim} onChange={event => set({ trim: event.target.checked })} />Add this frame’s little pictures</label>
      <p className="field-help">With the wide picture layout and no header picture, they fill the top too.</p>
      {back('trim', 'little pictures')}
    </>)}
    {choices('layout', 'layout', LAYOUT_NAMES, !input.portraitUrl && !site.banner && <p className="field-help">The first two look alike until there is a portrait or a header picture.</p>)}
    {choices('lettering', 'lettering', LETTERS)}
    <Fold title="Stickers" now={site.stickers.join(' ') || 'None'}>{() => <fieldset className="rd-site-stickers">
      <legend>Up to eight. Wide screens show them all, phones the first four you picked.</legend>
      {SITE_STICKERS.map(sticker => <label key={sticker}><input type="checkbox" checked={site.stickers.includes(sticker)} disabled={site.stickers.length >= 8 && !site.stickers.includes(sticker)}
        onChange={event => onChange({ ...site, stickers: event.target.checked ? [...site.stickers, sticker] : site.stickers.filter(kept => kept !== sticker) })} />{sticker}</label>)}
      {site.stickers.length > 0 && <button type="button" className="text-button" onClick={() => onChange({ ...site, stickers: [] })}>Take all stickers off</button>}
    </fieldset>}</Fold>
    <Fold title="World and page type" now={WORLDS[site.world].label}>{() => <>
      <WorldField site={site} onChange={onChange} />
      <button type="button" className="secondary-button" onClick={onSimple}>Use the simple page</button>
      <p className="field-help">Goes back to the page without a look. Your pages here are kept.</p>
      {onUnpublish && <><button type="button" className="secondary-button" onClick={onUnpublish}>Unpublish</button>
      <p className="field-help">Takes the pages down. The link goes back to showing just their card.</p></>}
    </>}</Fold>
  </>
}
