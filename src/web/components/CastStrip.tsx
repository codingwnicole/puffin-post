import type { CSSProperties } from 'react'
import InitialsAvatar from './InitialsAvatar'

export type CastMember = { id: string; name: string; color: string | null; iconObjectKey: string | null; threadCounts?: { total: number; mine: number; theirs: number } }

// Every active character, including ones with no scenes yet, so nobody vanishes from the Dashboard. Tap to filter.
export default function CastStrip({ cast, selected, onSelect, away = false }: { away?: boolean; cast: CastMember[]; selected: string; onSelect: (id: string) => void }) {
  if (!cast.length) return null
  return <div className="rd-cast" role="group" aria-label="Filter by character">
    {cast.map(member => {
      const counts = member.threadCounts ?? { total: 0, mine: 0, theirs: 0 }
      const on = selected === member.id
      return <button key={member.id} type="button" className="rd-cast-chip" title={member.name} aria-pressed={on} style={member.color ? { '--cc': member.color } as CSSProperties : undefined} onClick={() => onSelect(on ? '' : member.id)}>
        <InitialsAvatar name={member.name} color={member.color ?? undefined} imageUrl={member.iconObjectKey ? `/api/characters/${member.id}/icon?v=${encodeURIComponent(member.iconObjectKey)}` : null} />
        <span><strong>{member.name}</strong><small>{counts.total ? `${counts.total} ${counts.total === 1 ? 'thread' : 'threads'}${counts.mine && !away ? ` · ${counts.mine} owed` : ''}` : 'No threads yet'}</small></span>
      </button>
    })}
  </div>
}
