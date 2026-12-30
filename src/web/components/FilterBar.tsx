import { useState, type ReactNode } from 'react'
import type { TrackingOptions } from '../lib/api'
import type { FilterTag } from './TagChooser'

export type ArchiveView = 'active' | 'archived' | 'finished' | 'all'
export interface InboxFilters { status:string; characterId:string; tagId:string; q:string; oldestFirst:boolean; archiveView:ArchiveView }
export const DEFAULT_FILTERS: InboxFilters = { status:'', characterId:'', tagId:'', q:'', oldestFirst:false, archiveView:'active' }
export type InboxSort = 'waiting' | 'recent' | 'character' | 'partner'
export const SORT_LABELS: Record<InboxSort, string> = { waiting:'Waiting longest', recent:'Recent activity', character:'Character', partner:'Partner' }

const activeCount = (f: InboxFilters) => [f.status, f.characterId, f.tagId, f.q.trim(), f.oldestFirst, f.archiveView !== 'active'].filter(Boolean).length

// Always on screen: hiding filters behind a toggle hid the state of the queue. Characters filter from the cast strip.
export default function FilterBar({ filters, tags, onChooseTags, sort, onSort, onChange, partnerOn=false, children }:{partnerOn?:boolean;children?:ReactNode;filters:InboxFilters;options?:TrackingOptions;tags:FilterTag[];onChooseTags:()=>void;sort:InboxSort;onSort:(next:InboxSort)=>void;onChange:(next:InboxFilters)=>void}) {
  const active = activeCount(filters) + Number(partnerOn)
  // On a phone the five controls pushed the first owed card off the screen, so there they fold into one line that still
  // says how many are on. The character and partner rows (children) fold with them.
  const [open, setOpen] = useState(() => active > 0 || !window.matchMedia('(max-width:600px)').matches)
  // A tag already selected (an old link) stays listed even when it is not chosen.
  const options = tags.filter(tag => tag.inFilter || tag.id === filters.tagId)
  return <details className="filter-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Sort and filter{active > 0 ? ` · ${active} on` : ''}</summary>
    {children}
    <div className="filter-bar" aria-label="Filter replies">
      <label>Turn<select value={filters.status} onChange={e=>onChange(e.target.value==='archived'?{...filters,status:'',archiveView:'archived'}:{...filters,status:e.target.value})}><option value="">Any turn</option><option value="your_turn">Your turn</option><option value="their_turn">Their turn</option><option value="queued">On hold</option></select></label>
      <label>Archive<select value={filters.archiveView} onChange={e=>onChange({...filters,archiveView:e.target.value as ArchiveView,status:''})}><option value="active">Active threads</option><option value="archived">Archived threads</option><option value="finished">Finished threads</option><option value="all">All threads</option></select></label>
      {options.length>0&&<label>Tag<select value={filters.tagId} onChange={e=>onChange({...filters,tagId:e.target.value})}><option value="">All tags</option>{options.map(x=><option value={x.id} key={x.id}>{x.displayLabel}</option>)}</select></label>}
      <label>Sort by<select value={sort} onChange={e=>onSort(e.target.value as InboxSort)}>{(Object.keys(SORT_LABELS) as InboxSort[]).map(key=><option key={key} value={key}>{SORT_LABELS[key]}</option>)}</select></label>
      <label>Search titles and names<input type="search" value={filters.q} onChange={e=>onChange({...filters,q:e.target.value})} /></label>
    </div>
    {tags.length > 0 && <button type="button" className="secondary-button" onClick={onChooseTags}>Choose tags</button>}
    {active > 0 && <button type="button" className="text-action" onClick={() => onChange(DEFAULT_FILTERS)}>Clear filters</button>}
  </details>
}
