import { useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { humanTag } from '../lib/tumblr-links'
import { formatTag, readTagFormat } from '../lib/tag-format'
import { TagFormatSelect } from './TagFormatSelect'

export type Assignment = { id: string; characterId: string; characterName: string; blogIdentifier: string; displayLabel: string; characterTag: string | null }
export type Connection = { id: string; status: string; blogs: string[]; assignments: Assignment[]; lastSynced?: string | null; lastError?: string | null; lastErrorAt?: string | null }
export const blogLabel = (value: string) => value.replace(/\.tumblr\.com$/i, '')

/** Give a character a blog. Always adds: nothing here can take a blog, tag or thread away from anyone.
 * Shared by Connected accounts and the Dashboard's setup list. */
export default function AssignBlogForm({ connections, characters, onAssigned }: { connections: Connection[]; characters: { id: string; name: string }[]; onAssigned: (message: string) => Promise<void> }) {
  const assigned = new Set(connections.flatMap(connection => connection.assignments.map(item => item.characterId)))
  const blogs = connections.flatMap((connection, index) => connection.blogs.map(name => ({ connection, account: index + 1, name, key: `${connection.id} ${name}` })))
  const [pickedCharacter, setCharacter] = useState(''), [pickedBlog, setBlog] = useState('')
  const [tag, setTag] = useState(''), [otherTags, setOtherTags] = useState<Record<string, string>>({})
  const [tagFormat, setTagFormat] = useState(readTagFormat), [saving, setSaving] = useState(false), [error, setError] = useState('')
  // Until the writer picks, offer the first of their own characters who has no blog yet.
  const character = characters.find(item => item.id === pickedCharacter) ?? characters.find(item => !assigned.has(item.id)) ?? characters[0]
  const blog = blogs.find(item => item.key === pickedBlog) ?? blogs[0]
  if (!character || !blog) return null
  const suggestTag = (name: string) => formatTag(name, tagFormat)
  // Other characters already on the chosen blog. A shared blog tells characters apart by tag, so the new one needs a
  // tag, and anyone who currently "writes every post here" gets one too. Nothing is removed; threads stay attached.
  const here = blog.connection.assignments.filter(item => item.blogIdentifier === blog.name)
  const sharing = here.filter(item => item.characterId !== character.id), untagged = sharing.filter(item => !item.characterTag)
  // The chosen character may already be on this blog: start from their saved tag so one click can't overwrite it.
  const current = here.find(item => item.characterId === character.id)
  const fallbackTag = current?.characterTag ? humanTag(current.characterTag) : suggestTag(character.name)
  const tagFor = (item: Assignment) => otherTags[item.id] ?? suggestTag(item.characterName)

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setSaving(true)
    const post = (characterId: string, characterTag: string) => api(`/connections/${blog.connection.id}/blogs`, 'POST', { characterId, blogIdentifier: blog.name, displayLabel: blog.name, characterTag })
    try {
      for (const item of untagged) await post(item.characterId, humanTag(tagFor(item)))
      await post(character.id, sharing.length || tag.trim() || current?.characterTag ? humanTag(tag || fallbackTag) : '')
      setTag(''); setOtherTags({}); setCharacter('')
      await onAssigned(`${character.name} now writes on ${blogLabel(blog.name)}. Existing threads and history are unchanged.`)
    } catch (problem) { setError((problem as Error).message) } finally { setSaving(false) }
  }

  return <form onSubmit={assign} className="assignment-form">
    <label>Character<select value={character.id} onChange={event => setCharacter(event.target.value)}>{characters.map(item => <option key={item.id} value={item.id}>{item.name}{assigned.has(item.id) ? ' (has a blog)' : ''}</option>)}</select></label>
    <label>Blog<select value={blog.key} onChange={event => setBlog(event.target.value)}>{blogs.map(item => <option key={item.key} value={item.key}>{blogLabel(item.name)}{connections.length > 1 ? ` (Tumblr account ${item.account})` : ''}</option>)}</select></label>
    <p className="field-help rd-span">{sharing.length ? `${sharing.map(item => item.characterName).join(', ')} already ${sharing.length === 1 ? 'writes' : 'write'} here.` : ''} When characters share a blog, Thread Buddy tells them apart by the tag you put on each one's posts.{sharing.length ? '' : ` Leave the tag empty if ${character.name} writes every post on this blog.`}</p>
    {sharing.length > 0 && <TagFormatSelect value={tagFormat} onChange={setTagFormat} />}
    <label>{character.name}’s tag<input value={tag} onChange={event => setTag(event.target.value)} maxLength={200} required={sharing.length > 0 && !current?.characterTag} placeholder={sharing.length > 0 ? `e.g. ${fallbackTag}` : ''} /><span className="field-help">{current ? `${character.name} is already on this blog. ` : ''}{tag.trim() || current?.characterTag ? `Saved as #${humanTag(tag || fallbackTag)}` : sharing.length ? `Type the tag exactly as it is on Tumblr.` : 'No tag: every post here counts as theirs.'}</span></label>
    {untagged.map(item => <label key={item.id}>{item.characterName}’s tag<input value={tagFor(item)} onChange={event => setOtherTags(all => ({ ...all, [item.id]: event.target.value }))} maxLength={200} required /><span className="field-help">{item.characterName} keeps their threads; from now on only posts tagged #{humanTag(tagFor(item))} count as theirs.</span></label>)}
    {error && <p role="alert" className="rd-span">{error}</p>}
    <button className="button" disabled={saving}>{saving ? 'Saving…' : 'Assign blog'}</button>
  </form>
}
