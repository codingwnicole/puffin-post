import type { TrackingOptions } from '../lib/api'

export type ArchiveView = 'active' | 'archived' | 'all'
export interface InboxFilters { status:string; characterId:string; tagId:string; q:string; oldestFirst:boolean; archiveView:ArchiveView }
export const DEFAULT_FILTERS: InboxFilters = { status:'', characterId:'', tagId:'', q:'', oldestFirst:false, archiveView:'active' }
export type InboxSort = 'waiting' | 'recent' | 'character' | 'partner'
export const SORT_LABELS: Record<InboxSort, string> = { waiting:'Waiting longest', recent:'Recent activity', character:'Character', partner:'Partner' }

const activeCount = (f: InboxFilters) => [f.status, f.characterId, f.tagId, f.q.trim(), f.oldestFirst, f.archiveView !== 'active'].filter(Boolean).length

// Always on screen: hiding filters behind a toggle hid the state of the queue. Characters filter from the cast strip.
export default function FilterBar({ filters, tags, sort, onSort, onChange }:{filters:InboxFilters;options?:TrackingOptions;tags:{id:string;displayLabel:string}[];sort:InboxSort;onSort:(next:InboxSort)=>void;onChange:(next:InboxFilters)=>void}) {
  const active = activeCount(filters)
  return <div className="filter-panel">
    <div className="filter-bar" aria-label="Filter replies">
      <label>Show<select value={filters.status} onChange={e=>onChange(e.target.value==='archived'?{...filters,status:'',archiveView:'archived'}:{...filters,status:e.target.value})}><option value="">All reply states</option><option value="your_turn">Your turn</option><option value="their_turn">Their turn</option><option value="queued">Queued</option></select></label>
      <label>Archive<select value={filters.archiveView} onChange={e=>onChange({...filters,archiveView:e.target.value as ArchiveView,status:''})}><option value="active">Active threads</option><option value="archived">Archived threads</option><option value="all">All threads</option></select></label>
      {tags.length>0&&<label>Tag<select value={filters.tagId} onChange={e=>onChange({...filters,tagId:e.target.value})}><option value="">All tags</option>{tags.map(x=><option value={x.id} key={x.id}>{x.displayLabel}</option>)}</select></label>}
      <label>Sort by<select value={sort} onChange={e=>onSort(e.target.value as InboxSort)}>{(Object.keys(SORT_LABELS) as InboxSort[]).map(key=><option key={key} value={key}>{SORT_LABELS[key]}</option>)}</select></label>
      <label>Search<input type="search" value={filters.q} onChange={e=>onChange({...filters,q:e.target.value})} placeholder="Scene, character, partner" /></label>
    </div>
    {active > 0 && <button type="button" className="text-action" onClick={() => onChange(DEFAULT_FILTERS)}>Clear filters</button>}
  </div>
}
