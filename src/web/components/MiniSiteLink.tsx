import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { draftSettled } from '../lib/reply-draft'

/** The way to the mini site builder. "Edit" once there is something to edit, published or not. */
export default function MiniSiteLink({ characterId }: { characterId: string }) {
  const [made, setMade] = useState(false)
  useEffect(() => {
    let active = true
    void draftSettled(`site:${characterId}`).then(() => api<{ draft?: { site?: { pages?: unknown[] } } | null }>(`/character-profiles/${characterId}`))
      .then(result => { if (active) setMade(Boolean(result.draft?.site?.pages?.length)) }, () => undefined) // the link works either way
    return () => { active = false }
  }, [characterId])
  return <a className="button secondary-button" href={`#mini-site/${characterId}`}>{made ? 'Edit mini site' : 'Make a mini site'}</a>
}
