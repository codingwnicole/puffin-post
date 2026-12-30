import { useState } from 'react'
import { PROFILE_SECTION_LABELS, PROFILE_SECTION_ORDER, type ProfileSection } from '../../shared/character-profile'
import { cardPieces, newBlock, type CharacterSite, type SiteBlock, type SiteBlockKind, type SitePage, type SiteWorld } from '../../shared/character-site'
import { WORLDS } from '../../shared/site-worlds'
import { addPiece, copyPiece, movePiece, pagesInOrder, PIECE_LIMIT, pieceKind, pieceName, removePiece, updatePiece } from '../lib/site-edit'
import { MoveButtons, SelectField } from './SiteFields'
import type { CardProfile } from './TradingCard'

type Change = (site: CharacterSite, group?: string) => void
const FULL = `A page holds ${PIECE_LIMIT} pieces, and this one is full.`

/** Size, folding, copying, moving away and removing: the things a piece needs now and then. */
export function PieceExtras({ block, page, site, onChange, onLeave }: { block: SiteBlock; page: SitePage; site: CharacterSite; onChange: Change; onLeave: (words: string) => void }) {
  const name = pieceName(block), others = pagesInOrder(site).filter(other => other !== page), full = page.blocks.length >= PIECE_LIMIT
  const [to, setTo] = useState('')
  const place = others.find(other => other.id === to) ?? others[0]
  return <>
    <SelectField label="Width" value={block.width} options={[['full', 'Full'], ['half', 'Half']]} onChange={width => onChange(updatePiece(site, { ...block, width }))} help="A half piece needs another half beside it, or it fills the row." />
    <SelectField label="Fold" value={block.fold} options={[['none', 'Not folded'], ['open', 'Starts open'], ['closed', 'Starts closed']]} onChange={fold => onChange(updatePiece(site, { ...block, fold }))} />
    {place && <div className="rd-site-to">
      <SelectField label="Move to another page" value={place.id} options={others.map(other => [other.id, other.name] as const)} onChange={setTo} />
      <button type="button" className="secondary-button" aria-label={`Move ${name} to ${place.name}`} disabled={place.blocks.length >= PIECE_LIMIT} onClick={() => { onChange(addPiece(removePiece(site, block.id), place.id, block)); onLeave(`${name} is on “${place.name}” now.`) }}>Move</button>
      {place.blocks.length >= PIECE_LIMIT && <p className="field-help">{FULL.replace('this one', 'that one')}</p>}
    </div>}
    <div className="actions">
      <button type="button" className="secondary-button" aria-label={`Duplicate ${name}`} disabled={full} onClick={() => onChange(copyPiece(site, block.id))}>Duplicate</button>
      <button type="button" className="text-button" aria-label={`Remove ${name}`} onClick={() => { onChange(removePiece(site, block.id)); onLeave(`${name} is gone. Undo brings it back.`) }}>Remove</button>
    </div>
    {full && <p className="field-help">{FULL}</p>}
  </>
}

/** The pieces on one page, in the order visitors read them. */
export default function SitePieces({ page, site, shows, onChange, onPick, onAdd, onLeave, focus }: {
  page: SitePage; site: CharacterSite; shows: (block: SiteBlock) => boolean; onChange: Change
  onPick: (piece: string) => void; onAdd: () => void; onLeave: (words: string) => void; focus: (id: string) => void
}) {
  const full = page.blocks.length >= PIECE_LIMIT
  return <>
    <ul className="rd-site-list" aria-label={`Pieces on ${page.name}`}>
      <li><div className="rd-site-line"><button type="button" className="rd-site-open" onClick={() => onPick('top')}><strong>Top of the page</strong><small>Name, tagline and picture</small></button></div></li>
      {page.blocks.map((block, at) => {
        const name = pieceName(block), kind = pieceKind(block)
        return <li key={block.id}>
          <div className="rd-site-line">
            <button type="button" className="rd-site-open" onClick={() => onPick(block.id)}><strong>{name}</strong><small>{[name !== kind && kind, !shows(block) && 'Hidden while empty'].filter(Boolean).join(' · ')}</small></button>
            <MoveButtons id={block.id} name={name} first={at === 0} last={at === page.blocks.length - 1} onMove={by => { onChange(movePiece(site, block.id, by)); focus(`${by < 0 ? 'up' : 'down'}-${block.id}`) }} />
          </div>
          <details className="rd-site-more"><summary aria-label={`More for ${name}`}>More</summary><div><PieceExtras {...{ block, page, site, onChange, onLeave }} /></div></details>
        </li>
      })}
    </ul>
    <button type="button" className="secondary-button" id="site-add" disabled={full} onClick={onAdd}>Add something</button>
    {full && <p className="field-help">{FULL}</p>}
  </>
}

type Choice = { name: string; about: string; make: (world: SiteWorld) => SiteBlock }
const of = (kind: SiteBlockKind, name: string, about: string): Choice => ({ name, about, make: world => newBlock(kind, world) })
const GROUPS: [string, Choice[]][] = [
  ['Words', [
    of('note', 'Note', 'A few words in a box'), of('facts', 'At a glance', 'Short labels and answers, like age or home'),
    { name: 'Right now', about: 'What they’re up to at the moment', make: world => ({ ...newBlock('facts', world), title: WORLDS[world].nowTitle, rows: WORLDS[world].now.map(label => ({ label, value: '' })) }) as SiteBlock },
    of('moments', 'Moments', 'A timeline with dates in your own words'), of('letter', 'Letter', 'One long letter that opens'),
  ]],
  ['People', [of('people', 'People', 'A little card for everyone in their life'), of('messages', 'Messages', 'A made-up conversation')]],
  ['Pictures', [of('snapshots', 'Pictures', 'Pictures with captions')]],
  ['Fun things', [
    of('buttons', 'Buttons', 'Big links to your pages or anywhere else'), of('badges', 'Badges', 'Tiny labels, like blinkies and stamps'),
    of('sliders', 'Sliders', 'Messy to tidy, all heart to all head'), of('pockets', 'Pockets', 'What they carry, and why'),
    of('music', 'Music', 'Their theme song, a playlist and a track list'), of('card', 'Trading card', 'Their trading card'),
  ]],
]

/** Everything that can go on a page, each with a line about what it is. */
export function PiecePicker({ world, sections, card, onAdd }: { world: SiteWorld; card: CardProfile; sections: Record<ProfileSection, string>; onAdd: (block: SiteBlock) => void }) {
  const own = PROFILE_SECTION_ORDER.map(section => ({ name: PROFILE_SECTION_LABELS[section], about: sections[section] ? 'Shows what you already wrote' : 'Nothing there yet', make: () => ({ ...newBlock('section', world), section }) as SiteBlock }))
  // Music is in the list already.
  const written = cardPieces(card, world).filter(block => block.kind !== 'music').map(block => ({ name: pieceName(block), about: 'What was on their card', make: () => block }))
  return <>{[...(written.length ? [['From their card', written] as [string, Choice[]]] : []), ...GROUPS, ['From the character’s page', own] as [string, Choice[]]].map(([group, choices]) => <section key={group} className="rd-site-group" aria-label={group}>
    <h3>{group}</h3>
    <ul>{choices.map(choice => <li key={choice.name}><button type="button" className="rd-site-open" onClick={() => onAdd(choice.make(world))}><strong>{choice.name}</strong><small>{choice.about}</small></button></li>)}</ul>
  </section>)}</>
}
