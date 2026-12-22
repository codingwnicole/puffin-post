import type { Database } from '../client'
import { composeTitle, threadTitles, type TitleRow } from '../../shared/thread-title'
import { shownNames } from '../../tumblr/thread-parser'

type BranchNames = { branchId: string; starterId: string; partnerId: string | null; musesJson: string; source: string; confidence: string; blog: string | null; label: string | null; ownCharacter: string | null }
type StarterTitle = { id: string; title: string; own: string; auto: number; seen: string | null; storedNames: string | null; label: string; startedAt: string; archived: number }
/** How one partner's part of the title was found, worst last. */
export type NameSource = 'you' | 'post' | 'tag' | 'remembered' | 'own_character' | 'partner_name' | 'blog' | 'nobody'
export type TitledThread = StarterTitle & { proposed: string; names: string; sources: NameSource[]; handles: string[]; unnamed: { branchId: string; partner: string }[] }

const list = (json: string): string[] => { try { const value: unknown = JSON.parse(json); return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [] } catch { return [] } }
const SOURCES: Record<string, NameSource> = { manual: 'you', high_confidence_tag: 'tag', learned: 'remembered' }
const bareBlog = (blog: string) => blog.replace(/\.tumblr\.com$/i, '')

function byStarter<T extends { starterId: string }>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) groups.set(row.starterId, [...groups.get(row.starterId) ?? [], row])
  return groups
}

/** Works out every title in the workspace from stored names. Reads only: nothing from Tumblr, no post text. */
export async function computeTitles(db: Database, workspaceId: string): Promise<TitledThread[]> {
  const [starters, branches, tags, workspace] = await Promise.all([
    db.prepare(`SELECT s.id, s.title, c.name AS own, s.title_auto AS auto, s.title_names_seen AS seen, s.title_names AS storedNames, s.title_label AS label,
      COALESCE(s.thread_started_at, s.created_at) AS startedAt, s.archived
      FROM starters s JOIN characters c ON c.workspace_id=s.workspace_id AND c.id=s.character_id WHERE s.workspace_id=?`).bind(workspaceId).all<StarterTitle>(),
    // One of the writer's own blogs with a single character on it says who that partner is.
    db.prepare(`SELECT b.id AS branchId, b.starter_id AS starterId, b.partner_id AS partnerId, b.partner_muses_json AS musesJson, b.partner_muses_source AS source, b.partner_muses_confidence AS confidence,
      p.blog_identifier AS blog, p.display_label AS label,
      (SELECT MIN(c.name) FROM character_blogs cb JOIN characters c ON c.workspace_id=cb.workspace_id AND c.id=cb.character_id
        WHERE cb.workspace_id=b.workspace_id AND cb.blog_identifier=p.blog_identifier HAVING COUNT(DISTINCT c.id)=1) AS ownCharacter
      FROM reply_branches b LEFT JOIN partners p ON p.workspace_id=b.workspace_id AND p.id=b.partner_id
      WHERE b.workspace_id=? ORDER BY b.created_at, b.id`).bind(workspaceId).all<BranchNames>(),
    db.prepare('SELECT st.starter_id AS starterId, t.display_label AS label FROM starter_tags st JOIN tags t ON t.workspace_id=st.workspace_id AND t.id=st.tag_id WHERE st.workspace_id=?')
      .bind(workspaceId).all<{ starterId: string; label: string }>(),
    db.prepare('SELECT title_joiner AS joiner FROM workspaces WHERE id=?').bind(workspaceId).first<{ joiner: string }>(),
  ])
  const tagsOf = byStarter(tags.results), branchesOf = byStarter(branches.results)
  const rows = starters.results.map(starter => {
    const sources: NameSource[] = [], handles: string[] = [], unnamed: TitledThread['unnamed'] = []
    const partners = (branchesOf.get(starter.id) ?? []).flatMap(branch => {
      const known = branch.confidence === 'high' ? shownNames(list(branch.musesJson), branch.source) : []
      if (branch.blog && !branch.blog.startsWith('manual:')) handles.push(bareBlog(branch.blog))
      if (list(branch.musesJson).length) handles.push(list(branch.musesJson).join(' ')) // so a title made from them isn't taken for the writer's
      const add = (source: NameSource, names: string[]) => { sources.push(source); return names }
      if (known.length) return add(SOURCES[branch.source] ?? 'post', known)
      if (branch.ownCharacter && branch.ownCharacter !== starter.own) return add('own_character', [branch.ownCharacter])
      if (branch.blog && !branch.blog.startsWith('manual:')) {
        unnamed.push({ branchId: branch.branchId, partner: `@${bareBlog(branch.blog)}` })
        return add('blog', [`@${bareBlog(branch.blog)}`])
      }
      return branch.label ? add('partner_name', [branch.label]) : []
    })
    return { starter, sources: sources.length ? sources : ['nobody' as const], handles, unnamed, row: { id: starter.id, own: starter.own, partners, label: starter.label, tags: (tagsOf.get(starter.id) ?? []).map(tag => tag.label), startedAt: starter.startedAt } satisfies TitleRow }
  })
  const titles = threadTitles(rows.map(({ row }) => row), workspace?.joiner)
  return rows.map(({ starter, sources, handles, unnamed }) => ({ ...starter, sources, handles, unnamed, proposed: titles.get(starter.id)!.title, names: titles.get(starter.id)!.names }))
}

const CONFIDENCE: Record<NameSource, string> = { you: 'high', post: 'high', tag: 'high', remembered: 'high', own_character: 'high', partner_name: 'medium', blog: 'low', nobody: 'none' }
const RANK = ['none', 'low', 'medium', 'high']

/**
 * Brings automatic titles up to date. Call it after anything that can change a name, a label or the setting.
 * Titles the writer owns, or has not reviewed yet, are never touched; only the names on offer are recorded for them.
 * ponytail: recomputes the whole workspace, because a clash can involve any thread. Fine for thousands; narrow it to the
 * threads sharing the changed names if that ever shows up in D1 time.
 */
export async function updateAutoTitles(db: Database, workspaceId: string): Promise<void> {
  const writes = (await computeTitles(db, workspaceId)).flatMap(thread => {
    const title = thread.auto ? thread.proposed.slice(0, 300) : thread.title
    if (title === thread.title && thread.names === thread.storedNames) return []
    const confidence = thread.sources.map(source => CONFIDENCE[source]).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0]
    return [db.prepare(`UPDATE starters SET title=CASE WHEN title_auto=1 THEN ? ELSE title END, title_names=?,
      title_source=CASE WHEN title_auto=1 THEN 'character_names' ELSE title_source END, title_confidence=CASE WHEN title_auto=1 THEN ? ELSE title_confidence END,
      title_evidence=CASE WHEN title_auto=1 THEN ? ELSE title_evidence END WHERE workspace_id=? AND id=?`)
      .bind(title, thread.names, confidence, thread.sources.join(', '), workspaceId, thread.id)]
  })
  for (let at = 0; at < writes.length; at += 100) await db.batch(writes.slice(at, at + 100))
}

/** Hands titles to the app (`apply`), or keeps the writer's own and stops offering these names (`keep`). */
export async function setTitleOwnership(db: Database, workspaceId: string, input: { apply?: string[]; keep?: string[] }): Promise<void> {
  if (input.apply?.length) await db.prepare(`UPDATE starters SET title_auto=1, title_manual_override_at=NULL, title_names_seen=NULL
    WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))`).bind(workspaceId, JSON.stringify(input.apply)).run()
  // Lock first, so working out the names can't replace the title being kept.
  const keep = (set: string) => input.keep?.length && db.prepare(`UPDATE starters SET ${set} WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))`)
    .bind(workspaceId, JSON.stringify(input.keep)).run()
  await keep('title_auto=0')
  await updateAutoTitles(db, workspaceId)
  await keep('title_names_seen=title_names')
}

/** Undo for a review: puts the old titles back and returns the threads to the list. */
export async function restoreTitles(db: Database, workspaceId: string, titles: { id: string; title: string }[]): Promise<void> {
  await db.prepare(`UPDATE starters SET title_auto=0, title_names_seen=NULL, title_source='manual',
    title=(SELECT json_extract(value,'$.title') FROM json_each(?1) WHERE json_extract(value,'$.id')=starters.id)
    WHERE workspace_id=?2 AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?1))`).bind(JSON.stringify(titles), workspaceId).run()
}

/** Threads from before this feature that nobody has reviewed. `handwritten` guesses that a person wrote the title, so approving everything skips it. */
export async function titlesToReview(db: Database, workspaceId: string) {
  const plain = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return (await computeTitles(db, workspaceId)).filter(thread => !thread.auto && thread.seen === null && !thread.archived).map(thread => {
    const machine = [thread.names, ...thread.handles.map(handle => composeTitle(thread.own, [handle])), ...thread.handles, 'Tumblr thread', 'Untitled scene', composeTitle(thread.own, ['Tumblr thread'])].map(plain)
    return { id: thread.id, current: thread.title, proposed: thread.proposed, sources: thread.sources, unnamed: thread.unnamed, handwritten: !machine.includes(plain(thread.title)) }
  })
}

/** The one character the writer has confirmed for this partner, or nothing when there are none or several. */
export async function rememberedNames(db: Database, workspaceId: string, partnerIds: string[]): Promise<Map<string, string[]>> {
  const rows = await db.prepare(`SELECT partner_id AS partnerId, MIN(partner_muses_json) AS musesJson FROM reply_branches
    WHERE workspace_id=? AND partner_id IN (SELECT value FROM json_each(?)) AND partner_muses_manual_override_at IS NOT NULL AND partner_muses_json<>'[]'
    GROUP BY partner_id HAVING COUNT(DISTINCT partner_muses_json)=1`).bind(workspaceId, JSON.stringify(partnerIds)).all<{ partnerId: string; musesJson: string }>()
  return new Map(rows.results.map(row => [row.partnerId, list(row.musesJson)]))
}
