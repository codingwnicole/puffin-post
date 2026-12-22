import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { Env } from '../worker'
import type { WorkspaceScope } from '../db/client'
import { requireWorkspace } from '../auth/sessions'
import { checkRateLimit } from '../auth/rate-limits'
import { createStarter, findTrackedThread, getStarter, updateAutomaticStarterFields, updateStarterAttribution, updateStarterTitle } from '../db/repositories/starters'
import { createReplyBranch, listInboxBranches, updateReplyBranch, upsertReplyBranch } from '../db/repositories/branches'
import { branchSchema, reference, starterSchema } from './tracking-validation'
import { canonicalBlogIdentifier, normalizeTumblrTag } from '../tumblr/normalize'
import { resolveTumblrPostLink } from '../tumblr/post-link'
import { createTumblrClient } from '../tumblr/client'
import { decryptToken } from '../tumblr/oauth'
import { groupChainTurns, latestDirectExchange, latestOwnReplies } from '../tumblr/refresh'
import { attributeStarterAuthor, ownedTumblrBlogs } from '../tumblr/blog-identities'
import { rememberedNames, restoreTitles, setTitleOwnership, titlesToReview, updateAutoTitles } from '../db/repositories/titles'
import { composeTitle } from '../shared/thread-title'
import { extractDirectReplyText, extractStablePremise, extractWhere, namesForPartner, parsePartnerMuses, storedEvidence, type ParsedField } from '../tumblr/thread-parser'

type Assignment = { id:string; characterId:string; characterTag:string|null; characterName:string }

async function characterBlogIdentifiers(scope: WorkspaceScope, characterId: string) {
  const blogs = await scope.db.prepare('SELECT blog_identifier AS blogIdentifier FROM character_blogs WHERE workspace_id=? AND character_id=?')
    .bind(scope.workspaceId, characterId).all<{ blogIdentifier: string }>()
  return new Set(blogs.results.map(blog => canonicalBlogIdentifier(blog.blogIdentifier)))
}

const premiseSchema = z.object({ premise: z.string().max(20000) })

async function applyPostTags(scope: WorkspaceScope, starterId: string, postTags: string[]) {
  for (const raw of postTags) {
    const label = raw?.trim()
    if (!label) continue
    const normalized = label.toLocaleLowerCase()
    let tag = await scope.db.prepare('SELECT id FROM tags WHERE workspace_id=? AND normalized_label=?').bind(scope.workspaceId, normalized).first<{ id: string }>()
    if (!tag) {
      const id = crypto.randomUUID()
      await scope.db.prepare('INSERT OR IGNORE INTO tags (id, workspace_id, normalized_label, display_label, color) VALUES (?,?,?,?,?)').bind(id, scope.workspaceId, normalized, label, null).run()
      tag = await scope.db.prepare('SELECT id FROM tags WHERE workspace_id=? AND normalized_label=?').bind(scope.workspaceId, normalized).first<{ id: string }>()
      if (!tag) continue
    }
    await scope.db.prepare('INSERT OR IGNORE INTO starter_tags (workspace_id, starter_id, tag_id) VALUES (?,?,?)').bind(scope.workspaceId, starterId, tag.id).run()
  }
}

export function starterRoutes() {
  const app = new Hono<{ Bindings:Env }>()

  async function findPost(scope:Awaited<ReturnType<typeof requireWorkspace>>, env:Env, postUrl:string, characterId?:string) {
    // Each lookup spends 2-5 of the app-wide Tumblr calls the sync shares (one more for a custom-domain blog;
    // reparse has its own tighter gate too).
    if (!(await checkRateLimit(scope.db, `tumblr-lookup:${scope.workspaceId}`, 40, 10 * 60_000)).allowed) throw new HTTPException(429, { message:'Too many Tumblr lookups. Wait a few minutes, or add this thread without a link.' })
    // Short tmblr.co links and custom-domain blogs resolve to name.tumblr.com + post id here.
    const reference = await resolveTumblrPostLink(postUrl, { consumerKey:env.TUMBLR_CONSUMER_KEY })
    const access = await scope.db.prepare(`SELECT tc.token_encrypted AS tokenEncrypted, tc.token_secret_encrypted AS tokenSecretEncrypted
      FROM tumblr_connections tc ${characterId ? 'LEFT JOIN character_blogs access_blog ON access_blog.workspace_id=tc.workspace_id AND access_blog.tumblr_connection_id=tc.id' : ''}
      WHERE tc.workspace_id=? AND tc.status='active'
      ORDER BY instr(tc.account_metadata_json, ?) > 0 DESC ${characterId ? ', access_blog.character_id=? DESC' : ''} LIMIT 1`)
      .bind(...[scope.workspaceId, JSON.stringify(reference.blogIdentifier), ...(characterId ? [characterId] : [])]).first<{tokenEncrypted:string;tokenSecretEncrypted:string}>()
    // Without an active connection we can't read the post from Tumblr. A
    // link-less (manual) scene never calls findPost, so reaching here with no
    // connection is a programming error — fail loudly rather than casting null.
    if (!access) throw new HTTPException(409, { message:'Connect a Tumblr account to this workspace before tracking a post link' })
    const connection: {tokenEncrypted:string;tokenSecretEncrypted:string} = access

    const rules = await scope.db.prepare(`SELECT cb.id, cb.character_id AS characterId, cb.character_tag AS characterTag, c.name AS characterName
      FROM character_blogs cb JOIN characters c ON c.workspace_id=cb.workspace_id AND c.id=cb.character_id
      JOIN tumblr_connections tc ON tc.workspace_id=cb.workspace_id AND tc.id=cb.tumblr_connection_id
      WHERE cb.workspace_id=? AND cb.blog_identifier=? AND tc.status='active'`).bind(scope.workspaceId, reference.blogIdentifier).all<Assignment>()
    const client = createTumblrClient({ consumerKey:env.TUMBLR_CONSUMER_KEY, consumerSecret:env.TUMBLR_CONSUMER_SECRET,
      token:await decryptToken(connection.tokenEncrypted,env.TOKEN_ENCRYPTION_KEY), tokenSecret:await decryptToken(connection.tokenSecretEncrypted,env.TOKEN_ENCRYPTION_KEY) })
    const clickedPost = await client.getPost(reference.blogIdentifier, reference.postId)
    if (canonicalBlogIdentifier(clickedPost.blogIdentifier) !== reference.blogIdentifier || clickedPost.id !== reference.postId) throw new HTTPException(400, { message:'Tumblr post could not be verified' })
    // Activity can point at the user's own reblog. Its wrapper often has no RP
    // header, so read the root starter for character/title extraction instead.
    const rootPost = clickedPost.rootPostId !== clickedPost.id || clickedPost.rootBlogIdentifier !== clickedPost.blogIdentifier
      ? await client.getPost(clickedPost.rootBlogIdentifier, clickedPost.rootPostId).catch(() => null)
      : clickedPost
    const post = rootPost ?? clickedPost
    const tags = new Set([...clickedPost.tags, ...post.tags].map(normalizeTumblrTag))
    const candidates = rules.results.filter(rule => !rule.characterTag || tags.has(normalizeTumblrTag(rule.characterTag))).map(rule => ({ characterId:rule.characterId, characterName:rule.characterName, characterTag:rule.characterTag }))
    const assignedBlogs = characterId ? await characterBlogIdentifiers(scope, characterId) : new Set<string>()
    const connectedAccounts = await scope.db.prepare("SELECT account_metadata_json AS metadata FROM tumblr_connections WHERE workspace_id=? AND status='active'").bind(scope.workspaceId).all<{metadata:string}>()
    const ownedBlogs = ownedTumblrBlogs(connectedAccounts.results.map(account => account.metadata))
    const connectedBlogs = ownedBlogs.identifiers
    // A newly created character and Tumblr's primary blog can legitimately be
    // absent from character_blogs for a moment. Connected account metadata is
    // still authoritative about which side of a reblog chain belongs to us.
    // Active account metadata is authoritative for all blogs the user owns,
    // including a primary blog that has not been assigned to this character.
    const ownBlogIdentifiers = new Set([...connectedBlogs, ...assignedBlogs])
    // Notes can be temporarily unavailable (including for deleted starters).
    // Keep the import usable, but only infer the starter author when Tumblr
    // actually resolved the root and the connected-blog evidence is sufficient.
    const notes = clickedPost.rootResolved
      ? await client.getThreadActivity(clickedPost.rootBlogIdentifier, clickedPost.rootPostId).catch(() => [])
      : []
    const selectedActivity = clickedPost.parentBlogIdentifier && clickedPost.rootResolved ? [{
      postId: clickedPost.id, blogIdentifier: clickedPost.blogIdentifier,
      parentBlogIdentifier: clickedPost.parentBlogIdentifier, timestamp: clickedPost.timestamp,
      tags: clickedPost.tags, blogUuid: null as string | null,
    }] : []
    const activityById = new Map([...notes, ...selectedActivity].map(activity => [activity.postId, activity]))
    const activities = [...activityById.values()]
    const starterAuthor = attributeStarterAuthor({ rootBlogIdentifier: clickedPost.rootBlogIdentifier,
      rootResolved: Boolean(clickedPost.rootResolved), rootPostAvailable: Boolean(rootPost), ownedBlogs })
    // Keep every observed participant available for an explicit choice. A
    // user's own sideblog can be the other writer when two of their muses RP
    // together; ownership only affects the automatic partner suggestion.
    const participants = new Set(activities.map(activity => activity.blogIdentifier))
    if (starterAuthor.status === 'partner' && starterAuthor.blogIdentifier) participants.add(starterAuthor.blogIdentifier)
    // A deleted first post can't say who wrote it, but the reblog still carries everyone's part.
    if (!rootPost) for (const voice of clickedPost.voices ?? []) participants.add(voice.blogIdentifier)
    // The user's other blogs (sideblogs, other muses) stay choosable — own characters can RP together —
    // but are never picked automatically as the writing partner.
    const workspaceBlogs = new Set([...connectedBlogs, ...(await scope.db.prepare('SELECT blog_identifier AS b FROM character_blogs WHERE workspace_id=?').bind(scope.workspaceId).all<{b:string}>()).results.map(row => canonicalBlogIdentifier(row.b))])
    const outside = [...participants].filter(blog => !workspaceBlogs.has(blog))
    const suggestedPartner = outside.length === 1 ? outside[0] : null
    const selectedCharacter = characterId ? await scope.db.prepare('SELECT name FROM characters WHERE workspace_id=? AND id=?').bind(scope.workspaceId, characterId).first<{name:string}>() : null
    const ownName = selectedCharacter?.name
    const structuralTexts = [...(clickedPost.voices??[]), ...(rootPost?.voices??[])].map(voice=>voice.text).filter(Boolean)
    const read = parsePartnerMuses(structuralTexts, [...tags], ownName ?? '', outside)
    // Another of the writer's own characters is not the partner's, unless the partner is one of the writer's blogs.
    const ownCast = new Set(outside.length ? (await scope.db.prepare('SELECT name FROM characters WHERE workspace_id=?').bind(scope.workspaceId).all<{ name:string }>()).results.map(row => row.name.toLocaleLowerCase()) : [])
    const names = (read.value ?? []).filter(name => !ownCast.has(name.toLocaleLowerCase()))
    const partnerMuses: ParsedField<string[]> = names.length ? { ...read, value:names } : { value:null, source:'unresolved', confidence:'none', evidence:null }
    // Who each blog here has been confirmed to play before, for a thread that doesn't say.
    const partnerRows = (await scope.db.prepare('SELECT id,blog_identifier AS blog FROM partners WHERE workspace_id=? AND blog_identifier IN (SELECT value FROM json_each(?))').bind(scope.workspaceId, JSON.stringify([...participants])).all<{ id:string; blog:string }>()).results
    const remembered = await rememberedNames(scope.db, scope.workspaceId, partnerRows.map(row => row.id))
    const existingStarterId = await findTrackedThread(scope.db, scope.workspaceId, [...clickedPost.threadPostIds, ...post.threadPostIds, reference.postId])
    const namesByPartner = await shareNames(scope, existingStarterId, partnerMuses, [...participants].filter(blog => outside.length === 0 || !workspaceBlogs.has(blog)), [...participants])
    // The post first, then who this partner was confirmed to play before.
    for (const row of partnerRows) if (remembered.has(row.id) && namesByPartner[row.blog]?.confidence !== 'high') namesByPartner[row.blog] = { value:remembered.get(row.id)!, source:'learned', confidence:'high', evidence:null }
    // The selected post may be a late reply with a different scene header. The
    // premise and setting belong to the root starter, so only read its voices.
    const rootTexts = (rootPost?.voices ?? []).map(voice => voice.text).filter(Boolean)
    const where = extractWhere(rootTexts)
    const rootDirectText = rootPost ? extractDirectReplyText(rootPost.voices, rootPost.blogIdentifier) : null
    const premise = extractStablePremise(rootDirectText, where.value)
    const partnerHandle = suggestedPartner?.replace(/\.tumblr\.com$/i, '') ?? null
    const suggested = suggestedPartner ? namesByPartner[suggestedPartner] : partnerMuses, confirmedPartnerNames = suggested?.confidence === 'high' ? suggested.value! : []
    const autoTitle = ownName ? composeTitle(ownName, confirmedPartnerNames.length ? confirmedPartnerNames : partnerHandle ? [`@${partnerHandle}`] : []) : ''
    const userMuse = { value:ownName??null, source:ownName?'confirmed_character_assignment':'unresolved', confidence:ownName?'high':'none', evidence:ownName?`Character assignment ${characterId}`:null }
    const previewText = extractDirectReplyText(clickedPost.voices,clickedPost.blogIdentifier)
    const latestReplyPreview = { value:previewText, source:previewText?'structured_metadata':'unresolved', confidence:previewText?'high':'none', evidence:previewText?`Post ${clickedPost.id} by ${clickedPost.blogIdentifier}`:null }
    return { client, activityAuthors: { ownedBlogs: connectedBlogs, assignedBlogs }, reference, tags:[...tags], candidates, title:post.title, characterName:ownName, userMuse, suggestedTitle:autoTitle, namesByPartner, startedAt:rootPost?.timestamp ?? null, partnerMuses, premise, latestReplyPreview, preview:previewText, summary:premise.value ?? '', sourceBlogIdentifier:reference.blogIdentifier, sourceBlogAssigned:rules.results.length > 0, sourceBlogOwned:connectedBlogs.has(reference.blogIdentifier) || rules.results.length > 0, starterAuthor, participants:[...participants].sort(), suggestedPartner, activities, ownBlogIdentifiers:[...ownBlogIdentifiers], threadRootId:clickedPost.rootPostId, threadRootBlogId:clickedPost.rootBlogIdentifier, threadRootResolved:Boolean(clickedPost.rootResolved), existingStarterId }
  }

  /** Which of the names in a post belong to which writer in the thread. */
  async function shareNames(scope:Awaited<ReturnType<typeof requireWorkspace>>, starterId:string|null, found:ParsedField<string[]>, writers:string[], blogs:string[]) {
    const tracked = starterId ? (await scope.db.prepare(`SELECT p.blog_identifier AS blog, b.partner_muses_json AS names FROM reply_branches b JOIN partners p ON p.workspace_id=b.workspace_id AND p.id=b.partner_id
      WHERE b.workspace_id=? AND b.starter_id=? AND b.partner_muses_confidence='high'`).bind(scope.workspaceId, starterId).all<{ blog:string; names:string }>()).results : []
    return Object.fromEntries(blogs.map(blog => [blog, namesForPartner(found, blog, [...new Set([...writers, ...tracked.map(row => row.blog)])].filter(other => other !== blog),
      tracked.filter(row => row.blog !== blog).flatMap(row => JSON.parse(row.names) as string[]))])) as Record<string, ParsedField<string[]>>
  }

  async function findOrCreatePartner(scope:Awaited<ReturnType<typeof requireWorkspace>>, blogIdentifier:string) {
    const blog = canonicalBlogIdentifier(blogIdentifier)
    const existing = await scope.db.prepare('SELECT id FROM partners WHERE workspace_id=? AND blog_identifier=?').bind(scope.workspaceId,blog).first<{id:string}>()
    if (existing) return existing.id
    const id = crypto.randomUUID()
    await scope.db.prepare('INSERT INTO partners (id,workspace_id,blog_identifier,display_label) VALUES (?,?,?,?)').bind(id,scope.workspaceId,blog,blog).run()
    return id
  }

  async function findOrCreateManualPartner(scope:Awaited<ReturnType<typeof requireWorkspace>>, label:string) {
    const displayLabel=label.trim()
    const existing=await scope.db.prepare('SELECT id FROM partners WHERE workspace_id=? AND lower(display_label)=lower(?) LIMIT 1').bind(scope.workspaceId,displayLabel).first<{id:string}>()
    if(existing)return existing.id
    const id=crypto.randomUUID()
    await scope.db.prepare('INSERT INTO partners (id,workspace_id,blog_identifier,display_label) VALUES (?,?,?,?)').bind(id,scope.workspaceId,`manual:${id}`,displayLabel).run()
    return id
  }

  app.get('/options', async c => {
    const scope = await requireWorkspace(c)
    const [characters, partners, groups, workspace] = await Promise.all([
      scope.db.prepare("SELECT id,name FROM characters WHERE workspace_id=? AND state != 'archived' ORDER BY name").bind(scope.workspaceId).all(),
      scope.db.prepare('SELECT id,display_label AS name FROM partners WHERE workspace_id=? ORDER BY display_label').bind(scope.workspaceId).all(),
      scope.db.prepare('SELECT id,name FROM rp_groups WHERE workspace_id=? ORDER BY name COLLATE NOCASE').bind(scope.workspaceId).all(),
      scope.db.prepare('SELECT title_joiner AS titleJoiner FROM workspaces WHERE id=?').bind(scope.workspaceId).first<{ titleJoiner:string }>(),
    ])
    return c.json({ characters:characters.results, partners:partners.results, groups:groups.results, titleJoiner:workspace?.titleJoiner })
  })

  app.post('/', async c => {
    const scope = await requireWorkspace(c)
    const input = starterSchema.parse(await c.req.json())
    const character = await scope.db.prepare('SELECT id,name FROM characters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,input.characterId).first<{ id:string; name:string }>()
    if (!character) throw new HTTPException(404, { message:'Character not found' })
    // A character may be brand new, use the account's primary blog, or simply
    // be tracking a partner's starter. The linked post is verified through the
    // workspace connection below; a per-character blog assignment is useful
    // for automation, but must not block a writer from tracking a scene.
    const found = input.postUrl ? await findPost(scope, c.env, input.postUrl, input.characterId) : null
    const memberships=await scope.db.prepare('SELECT group_id AS groupId FROM rp_group_characters WHERE workspace_id=? AND character_id=?').bind(scope.workspaceId,input.characterId).all<{groupId:string}>()
    const groupId=input.groupId ?? (memberships.results.length===1?memberships.results[0].groupId:null)
    if (groupId && !memberships.results.some(group=>group.groupId===groupId)) throw new HTTPException(400, { message:'Add this character to the RP section first' })
    // A tagged post can be a starter written on another person's blog, a shared-blog
    // post without a character tag, or a post Tumblr reports through an activity URL.
    // The person looking at it is the authority on which of their characters it is for;
    // character-blog rules help discover posts, but must never block that choice here.
    // Puffin can infer a sole participant. With several, it must ask which exchange
    // matters instead of silently tracking the wrong reblog chain.
    const partnerBlog = found && (input.partnerBlogIdentifier ? canonicalBlogIdentifier(input.partnerBlogIdentifier) : found.suggestedPartner)
    if (found && found.participants.length > 0 && !partnerBlog) throw new HTTPException(400, { message:'Choose the writing partner for this thread' })
    if (found && partnerBlog && !found.participants.includes(partnerBlog)) throw new HTTPException(400, { message:'Choose a writing partner detected on this thread' })
    // A group thread already tracked with other partners: the turn depends on the whole round.
    const otherBranches = found?.existingStarterId && partnerBlog ? (await scope.db.prepare(`SELECT b.id, p.blog_identifier AS partnerBlog, b.status, b.status_manual_override_at AS overrideAt
      FROM reply_branches b JOIN partners p ON p.id=b.partner_id AND p.workspace_id=b.workspace_id
      WHERE b.workspace_id=? AND b.starter_id=? AND b.archived_at IS NULL AND b.status != 'archived' AND p.blog_identifier != ?`)
      .bind(scope.workspaceId, found.existingStarterId, partnerBlog).all<{ id:string; partnerBlog:string; status:string; overrideAt:string|null }>()).results : []
    // Re-adding a partner whose branch you archived keeps that branch archived, so they stay out of the round.
    const partnerArchived = found?.existingStarterId && partnerBlog ? Boolean(await scope.db.prepare(`SELECT 1 FROM reply_branches b JOIN partners p ON p.id=b.partner_id AND p.workspace_id=b.workspace_id
      WHERE b.workspace_id=? AND b.starter_id=? AND p.blog_identifier=? GROUP BY p.blog_identifier HAVING SUM(b.archived_at IS NULL AND b.status != 'archived')=0`)
      .bind(scope.workspaceId, found.existingStarterId, partnerBlog).first()) : false
    const roundPartners = [...(partnerBlog && !partnerArchived ? [partnerBlog] : []), ...otherBranches.map(branch => branch.partnerBlog)]
    const group = found && partnerBlog ? groupChainTurns(found.ownBlogIdentifiers, roundPartners, found.activities, found.starterAuthor.status==='user') : undefined
    const latest = found && partnerBlog ? group?.get(partnerBlog) ?? latestDirectExchange(found.ownBlogIdentifiers,found.threadRootBlogId,partnerBlog,found.activities,found.starterAuthor.status==='user') : undefined
    const latestPost = latest && found ? await found.client.getPost(latest.activity.blogIdentifier, latest.activity.postId).catch(() => null) : null
    if (found && (partnerBlog || input.partnerName?.trim()) && !latest && found.starterAuthor.status === 'unresolved' && !input.initialTurn) {
      throw new HTTPException(400, { message:'Tumblr could not verify who wrote the original starter. Choose whose turn it is before adding this thread.' })
    }
    const manualId=crypto.randomUUID()
    // Already tracked (any blog, any character): reuse that thread, never a second copy.
    const existing = found?.existingStarterId ? await getStarter(scope, found.existingStarterId) : null
    if (existing && found) await updateStarterAttribution(scope, existing.id, {
      rootPostId: found.threadRootId, rootBlogIdentifier: found.threadRootBlogId,
      rootResolved: found.threadRootResolved, attribution: found.starterAuthor,
    })
    const manualTitle = Boolean(input.title?.trim())
    const manualDescription = Boolean(input.description?.trim())
    const description = input.description?.trim() ?? found?.summary ?? ''
    const starter = existing ?? await createStarter({ ...scope, characterId:input.characterId, groupId,
      title:input.title?.trim() || found?.suggestedTitle || character.name,
      titleSource:manualTitle ? 'manual' : 'character_names', titleConfidence:manualTitle ? 'high' : 'none',
      titleEvidence:manualTitle ? 'Entered by the writer' : '',
      rootBlogId:found?.reference.blogIdentifier ?? 'manual', rootPostId:found?.reference.postId ?? manualId,
      threadRootId:found?.threadRootId ?? manualId, threadRootBlogId:found?.threadRootBlogId ?? 'manual',
      description, premise:description,
      descriptionSource:manualDescription ? 'manual' : found?.premise.source ?? 'unresolved',
      descriptionConfidence:manualDescription ? 'high' : found?.premise.confidence ?? 'none',
      descriptionEvidence:manualDescription ? 'Entered by the writer' : found?.premise.evidence ?? '',
      premiseSource:manualDescription ? 'manual' : found?.premise.source ?? 'unresolved',
      premiseConfidence:manualDescription ? 'high' : found?.premise.confidence ?? 'none',
      premiseEvidence:manualDescription ? 'Entered by the writer' : found?.premise.evidence ?? '',
      starterAuthorStatus:found?.starterAuthor.status ?? 'unresolved',
      starterAuthorBlogId:found?.starterAuthor.blogIdentifier ?? null,
      starterAuthorBlogUuid:found?.starterAuthor.blogUuid ?? null,
      starterAuthorSource:found?.starterAuthor.source ?? 'unresolved',
      starterAuthorConfidence:found?.starterAuthor.confidence ?? 'none',
      starterAuthorEvidence:found?.starterAuthor.evidence ?? '',
      starterAuthorCheckedAt:new Date().toISOString(), threadRootResolved:Boolean(found?.threadRootResolved),
    })
    if (!existing && found?.startedAt) await scope.db.prepare('UPDATE starters SET thread_started_at=? WHERE workspace_id=? AND id=?').bind(found.startedAt, scope.workspaceId, starter.id).run()
    const persistedStarter = existing ? await getStarter(scope, existing.id) : starter
    const partnerId=partnerBlog ? await findOrCreatePartner(scope,partnerBlog) : input.partnerName?.trim() ? await findOrCreateManualPartner(scope,input.partnerName) : null
    // Remember the partner's permanent Tumblr id so sync can follow a later rename.
    const partnerUuid = partnerBlog ? found?.activities.find(activity => activity.blogIdentifier === partnerBlog && activity.blogUuid)?.blogUuid : null
    if (partnerId && partnerUuid) await scope.db.prepare('UPDATE partners SET blog_uuid=? WHERE workspace_id=? AND id=? AND blog_uuid IS NULL').bind(partnerUuid, scope.workspaceId, partnerId).run()
    if (found?.tags?.length) await applyPostTags(scope, starter.id, found.tags)
    const directReply = latestPost && latest ? extractDirectReplyText(latestPost.voices, latest.activity.blogIdentifier) : null
    const latestReplyExcerpt = directReply ? directReply.replace(/\s+/gu, ' ').trim().slice(0, 500) : null
    const rootOwnerTurn = found?.starterAuthor.status === 'user' ? 'their_turn' : found?.starterAuthor.status === 'partner' ? 'your_turn' : null
    const initialTurn = latest?.status ?? rootOwnerTurn ?? input.initialTurn ?? 'your_turn'
    const ownReplies = found && partnerBlog ? latestOwnReplies({
      ownedBlogs: found.activityAuthors.ownedBlogs,
      // Re-imports preserve the tracked character even when the request names another one.
      assignedBlogs: persistedStarter.characterId === input.characterId
        ? found.activityAuthors.assignedBlogs
        : await characterBlogIdentifiers(scope, persistedStarter.characterId),
      rootBlog: found.threadRootBlogId, partnerBlog, activities: found.activities,
    }) : undefined
    const partnerNames = partnerBlog ? found?.namesByPartner[partnerBlog] : undefined
    const upserted = (partnerId || !found)
      ? await upsertReplyBranch({ ...scope, starterId: persistedStarter.id, partnerId, status: initialTurn, latestPostId: latest?.activity.postId, lastPoster: latest?.activity.blogIdentifier, lastActivityAt: latest?.activity.timestamp, latestReplyExcerpt,
          ownReplies,
          latestReplySource: latestReplyExcerpt ? 'structured_metadata' : 'unresolved', latestReplyConfidence: latestReplyExcerpt ? 'high' : 'none',
          latestReplyEvidence: latest?.activity ? `Post ${latest.activity.postId} by ${latest.activity.blogIdentifier}` : '',
          // Nothing found: leave out, so adding a tracked thread again never clears names it already has.
          ...(partnerNames?.value ? { partnerMuses: partnerNames.value, partnerMusesSource: partnerNames.source, partnerMusesConfidence: partnerNames.confidence, partnerMusesEvidence: storedEvidence(partnerNames) } : {}) })
      : null
    const branch = upserted && input.partnerMuses?.length ? await updateReplyBranch(scope, upserted.id, { partnerMuses:input.partnerMuses }) : upserted
    // Adding a partner can turn a thread into a group, which changes the other partners' turns too.
    // A manual turn choice or a queued branch is left alone, as sync does until newer Tumblr activity arrives.
    if (group) for (const other of otherBranches) {
      const turn = group.get(other.partnerBlog)
      // A queued branch stays queued, as sync leaves it, until a new post arrives there.
      if (!turn || other.status !== 'your_turn' && other.status !== 'their_turn') continue
      if (other.overrideAt !== null && !(turn.activity.timestamp > other.overrideAt)) continue
      // Every group branch records the same latest post, so it gets that post's excerpt (or none).
      const excerpt = latest?.activity.postId === turn.activity.postId ? latestReplyExcerpt : null
      await scope.db.prepare(`UPDATE reply_branches SET status=?, latest_post_id=?, last_poster=?, last_activity_at=?, status_manual_override_at=NULL,
        latest_reply_excerpt=?, latest_reply_source=?, latest_reply_confidence=?, latest_reply_evidence=? WHERE workspace_id=? AND id=?`)
        .bind(turn.status, turn.activity.postId, turn.activity.blogIdentifier, turn.activity.timestamp,
          excerpt, excerpt ? 'structured_metadata' : 'unresolved', excerpt ? 'high' : 'none', `Post ${turn.activity.postId} by ${turn.activity.blogIdentifier}`, scope.workspaceId, other.id).run()
    }
    if (!existing) await setTitleOwnership(scope.db, scope.workspaceId, manualTitle ? { keep:[starter.id] } : { apply:[starter.id] })
    else await updateAutoTitles(scope.db, scope.workspaceId)
    return c.json({ ...await getStarter(scope, persistedStarter.id), branch }, 201)
  })

  app.post('/resolve', async c => {
    const scope = await requireWorkspace(c)
    const body = await c.req.json<{ postUrl?:string; characterId?:string }>()
    if (!body.postUrl) throw new HTTPException(400, { message:'Paste a Tumblr post link' })
    const { client: _client, activityAuthors: _activityAuthors, ...resolved } = await findPost(scope, c.env, body.postUrl, body.characterId)
    return c.json(resolved)
  })
  app.get('/titles', async c => { const scope = await requireWorkspace(c); return c.json({ items: await titlesToReview(scope.db, scope.workspaceId) }) })
  app.post('/titles', async c => {
    const scope = await requireWorkspace(c), ids = z.array(reference).max(2000).optional()
    const { restore, ...choice } = z.object({ apply:ids, keep:ids, restore:z.array(z.object({ id:reference, title:z.string().min(1).max(300) })).max(2000).optional() }).strict().parse(await c.req.json())
    if (restore) await restoreTitles(scope.db, scope.workspaceId, restore)
    await setTitleOwnership(scope.db, scope.workspaceId, choice)
    return c.body(null, 204)
  })
  app.patch('/:starterId', async c => {
    const scope = await requireWorkspace(c)
    const body = z.object({ title:z.string().trim().min(1).max(300).optional(), description:z.string().max(20000).optional(), label:z.string().trim().max(40).optional() }).strict().refine(value=>Object.values(value).some(field=>field!==undefined)).parse(await c.req.json())
    const id = c.req.param('starterId')
    if (body.title !== undefined || body.description !== undefined) await updateStarterTitle(scope, id, body.title, body.description)
    if (body.label !== undefined) await scope.db.prepare('UPDATE starters SET title_label=? WHERE workspace_id=? AND id=?').bind(body.label, scope.workspaceId, id).run()
    // A title the writer typed is theirs from here on.
    if (body.title !== undefined) await setTitleOwnership(scope.db, scope.workspaceId, { keep:[id] })
    else if (body.label !== undefined) await updateAutoTitles(scope.db, scope.workspaceId)
    return c.json(await getStarter(scope, id))
  })
  app.get('/:starterId', async c => { const scope = await requireWorkspace(c), id = c.req.param('starterId'); return c.json({ starter:await getStarter(scope,id), branches:await listInboxBranches({ ...scope,starterId:id,includeArchived:true }) }) })

  app.post('/:starterId/archive', async c => {
    const scope=await requireWorkspace(c)
    const starterId=c.req.param('starterId')
    if(!await scope.db.prepare('SELECT id FROM starters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,starterId).first()) throw new HTTPException(404,{message:'Starter not found'})
    await scope.db.prepare('UPDATE starters SET archived=1, archived_at=? WHERE workspace_id=? AND id=?').bind(new Date().toISOString(),scope.workspaceId,starterId).run()
    return c.json({ starter: await getStarter(scope,starterId) },200)
  })

  app.post('/:starterId/restore', async c => {
    const scope=await requireWorkspace(c)
    const starterId=c.req.param('starterId')
    if(!await scope.db.prepare('SELECT id FROM starters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,starterId).first()) throw new HTTPException(404,{message:'Starter not found'})
    await scope.db.prepare('UPDATE starters SET archived=0, archived_at=NULL WHERE workspace_id=? AND id=?').bind(scope.workspaceId,starterId).run()
    return c.json({ starter: await getStarter(scope,starterId) },200)
  })

  app.patch('/:starterId/premise', async c => {
    const scope=await requireWorkspace(c)
    const starterId=c.req.param('starterId')
    const body=premiseSchema.parse(await c.req.json().catch(()=>({})))
    if(!await scope.db.prepare('SELECT id FROM starters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,starterId).first()) throw new HTTPException(404,{message:'Starter not found'})
    const editedAt = new Date().toISOString()
    await scope.db.prepare(`UPDATE starters SET premise=?, description=?,
      premise_source='manual', premise_confidence='high', premise_evidence='Edited by the writer', premise_manual_override_at=?,
      description_source='manual', description_confidence='high', description_evidence='Edited by the writer', description_manual_override_at=?
      WHERE workspace_id=? AND id=?`).bind(body.premise,body.premise,editedAt,editedAt,scope.workspaceId,starterId).run()
    return c.json(await getStarter(scope,starterId),200)
  })
  app.post('/:starterId/reparse', async c => {
    const scope = await requireWorkspace(c)
    if (!(await checkRateLimit(scope.db, `reparse:${scope.workspaceId}`, 6, 60_000)).allowed) throw new HTTPException(429, { message:'Too many refreshes. Wait a minute and try again.' })
    const starter = await getStarter(scope, c.req.param('starterId'))
    if (starter.rootBlogId === 'manual') throw new HTTPException(400, { message:'Manual scenes do not have a Tumblr post to read' })
    const found = await findPost(scope, c.env, `https://www.tumblr.com/${starter.rootBlogId.replace(/\.tumblr\.com$/i, '')}/${starter.rootPostId}`, starter.characterId)
    // Names the writer typed stay; everyone else's are read again.
    for (const [blog, names] of Object.entries(found.namesByPartner)) if (names.value) await scope.db.prepare(`UPDATE reply_branches SET partner_muses_json=?,partner_muses_source=?,partner_muses_confidence=?,partner_muses_evidence=?
      WHERE workspace_id=? AND starter_id=? AND partner_id IN (SELECT id FROM partners WHERE workspace_id=? AND blog_identifier=?) AND partner_muses_manual_override_at IS NULL AND (?='high' OR partner_muses_confidence<>'high')`)
      .bind(JSON.stringify(names.value), names.source, names.confidence, storedEvidence(names), scope.workspaceId, starter.id, scope.workspaceId, blog, names.confidence).run()
    await updateAutoTitles(scope.db, scope.workspaceId)
    return c.json(await updateAutomaticStarterFields(scope, starter.id, {
      description:found.premise.value, descriptionSource:found.premise.source, descriptionConfidence:found.premise.confidence, descriptionEvidence:found.premise.evidence,
      premise:found.premise.value, premiseSource:found.premise.source, premiseConfidence:found.premise.confidence, premiseEvidence:found.premise.evidence,
    }))
  })
  app.delete('/:starterId', async c => {
    const scope=await requireWorkspace(c),id=c.req.param('starterId')
    if(!await scope.db.prepare('SELECT id FROM starters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,id).first()) throw new HTTPException(404,{message:'Starter not found'})
    await scope.db.batch([
      scope.db.prepare('DELETE FROM reply_drafts WHERE workspace_id=? AND converted_starter_id=?').bind(scope.workspaceId,id),
      scope.db.prepare('DELETE FROM activities WHERE workspace_id=? AND starter_id=?').bind(scope.workspaceId,id),
      scope.db.prepare('DELETE FROM starter_tags WHERE workspace_id=? AND starter_id=?').bind(scope.workspaceId,id),
      scope.db.prepare('DELETE FROM reply_branches WHERE workspace_id=? AND starter_id=?').bind(scope.workspaceId,id),
      scope.db.prepare('DELETE FROM starters WHERE workspace_id=? AND id=?').bind(scope.workspaceId,id),
    ])
    await updateAutoTitles(scope.db, scope.workspaceId)
    return c.body(null,204)
  })
  app.post('/:starterId/branches', async c => {
    const scope = await requireWorkspace(c)
    const branch = await createReplyBranch({ ...scope,starterId:c.req.param('starterId'),...branchSchema.parse(await c.req.json()) })
    await updateAutoTitles(scope.db, scope.workspaceId)
    return c.json(branch,201)
  })
  return app
}
