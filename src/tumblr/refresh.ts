import type { TumblrActivity } from './client'

export interface RefreshBranch {
  id: string
  partnerBlogIdentifier: string | null
  latestPostId: string | null
  status: string
  statusManualOverrideAt: string | null
  archivedAt?: string | null
}

export interface RefreshInput {
  workspaceId: string
  starterId: string
  rootBlogIdentifier: string
  rootAuthorIsUser?: boolean
  ownBlogIdentifiers: string[]
  branches: RefreshBranch[]
  activities: TumblrActivity[]
  now: Date
}

export interface RefreshResult { updatedBranchIds:string[]; detectedActivityCount:number }

/** The writer's blogs for one branch. The branch's partner is never "you", even when it is one of
 * your own sideblogs (two of your muses writing together): the writer chose it as the other side. */
function ownBlogsFor(ownBlogs: Iterable<string>, partnerBlog: string) {
  const blogs = new Set(ownBlogs)
  blogs.delete(partnerBlog)
  return blogs
}

function isOwnReplyToPartner(activity: TumblrActivity, ownBlogs: ReadonlySet<string>, partnerBlog: string) {
  return activity.parentBlogIdentifier === partnerBlog && ownBlogs.has(activity.blogIdentifier)
}

export function latestOwnReplies(input: {
  ownedBlogs: ReadonlySet<string>
  assignedBlogs: ReadonlySet<string>
  rootBlog: string
  partnerBlog: string
  activities: TumblrActivity[]
}) {
  const latest = new Map<string, string>()
  const ownBlogs = ownBlogsFor(input.ownedBlogs, input.partnerBlog)
  for (const activity of input.activities) {
    if (!input.assignedBlogs.has(activity.blogIdentifier) || !isOwnReplyToPartner(activity, ownBlogs, input.partnerBlog)) continue
    // Tumblr notes without a publication timestamp are represented at the epoch.
    if (activity.timestamp <= '1970-01-01T00:00:00.000Z') continue
    const previous = latest.get(activity.blogIdentifier)
    if (!previous || activity.timestamp > previous) latest.set(activity.blogIdentifier, activity.timestamp)
  }
  return latest
}

export function latestDirectExchange(ownBlogIdentifiers:string[], rootBlogIdentifier:string, partnerBlogIdentifier:string, activities:TumblrActivity[], rootAuthorIsUser = ownBlogIdentifiers.includes(rootBlogIdentifier)) {
  // "You replied" never counts the partner's own blog; "they replied to you" keeps the original rule.
  const allOwnBlogs = new Set(ownBlogIdentifiers)
  const ownBlogs = ownBlogsFor(ownBlogIdentifiers, partnerBlogIdentifier)
  let latest: { activity:TumblrActivity; status:'your_turn'|'their_turn' } | undefined
  for (const activity of [...activities].sort((left,right) => left.timestamp.localeCompare(right.timestamp))) {
    const isPartnerActivity = activity.blogIdentifier === partnerBlogIdentifier
    const parent = activity.parentBlogIdentifier ?? ''
    // A partner reblogging from you (or from your root) means their turn is over; you owe the next reply.
    if (isPartnerActivity && (allOwnBlogs.has(parent) || parent === rootBlogIdentifier && rootAuthorIsUser)) latest = { activity, status:'your_turn' }
    if (isOwnReplyToPartner(activity, ownBlogs, partnerBlogIdentifier)) latest = { activity, status:'their_turn' }
  }
  return latest
}

export type TurnStatus = 'your_turn' | 'their_turn'

function comparePostIds(left: string, right: string) {
  if (/^\d+$/.test(left) && /^\d+$/.test(right)) return left.length - right.length || left.localeCompare(right)
  return 0
}

/**
 * Group threads: two or more tracked partners in one reblog chain, where at least one partner
 * answered another partner (you → Kit → Mo → you). The one-to-one rule above gets these wrong,
 * because Mo answering Kit is never "a reply to you". Here a round has to finish before you owe
 * the next post: it is your turn once every tracked partner has posted since your latest post.
 * Only the partner who posted last shows "your turn", so the thread appears once on the
 * dashboard; the other branches show "their turn". Every branch records the chain's latest post.
 * Returns undefined when the thread is not a group chain, so callers keep the one-to-one rule.
 */
export function groupChainTurns(ownBlogIdentifiers: string[], partnerBlogIdentifiers: string[], activities: TumblrActivity[], rootAuthorIsUser: boolean) {
  const partners = new Set(partnerBlogIdentifiers)
  if (partners.size < 2) return undefined
  // Your own sideblog tracked as a partner (two of your muses together) stays a partner here too.
  const own = new Set(ownBlogIdentifiers)
  for (const partner of partners) own.delete(partner)
  const posts = activities
    .filter(activity => own.has(activity.blogIdentifier) || partners.has(activity.blogIdentifier))
    // Tumblr timestamps are whole seconds; within a second, the higher post id is the newer post.
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp) || comparePostIds(left.postId, right.postId))
  const chained = posts.some(activity => partners.has(activity.blogIdentifier)
    && activity.parentBlogIdentifier !== null && activity.parentBlogIdentifier !== activity.blogIdentifier
    && partners.has(activity.parentBlogIdentifier))
  const latest = posts.at(-1)
  if (!chained || !latest) return undefined
  let lastOwn = -1
  posts.forEach((activity, index) => { if (own.has(activity.blogIdentifier)) lastOwn = index })
  const since = posts.slice(lastOwn + 1).filter(activity => partners.has(activity.blogIdentifier))
  // A group you joined (or started) waits for the whole round; one you have not answered yet
  // is yours as soon as anyone in it has posted.
  const youAreIn = lastOwn >= 0 || rootAuthorIsUser
  const roundDone = youAreIn ? [...partners].every(partner => since.some(activity => activity.blogIdentifier === partner)) : since.length > 0
  const nextUp = roundDone ? since.at(-1)?.blogIdentifier : undefined
  return new Map([...partners].map(partner => [partner, { activity: latest, status: (partner === nextUp ? 'your_turn' : 'their_turn') as TurnStatus }]))
}

/** Finds the latest direct exchange between a tracked partner and one of the character's blogs,
 * or the group turn when the tracked partners share one chain (see groupChainTurns). */
export async function refreshStarterBranches(input:RefreshInput, apply:(branch:RefreshBranch, activity:TumblrActivity, status:'your_turn'|'their_turn') => Promise<void>):Promise<RefreshResult> {
  const updatedBranchIds:string[] = []
  const rootAuthorIsUser = input.rootAuthorIsUser ?? input.ownBlogIdentifiers.includes(input.rootBlogIdentifier)
  // Archived branches are out of the round: archiving a partner who left stops the group waiting on them.
  const activePartners = input.branches.filter(branch => branch.partnerBlogIdentifier && !branch.archivedAt && branch.status !== 'archived').map(branch => branch.partnerBlogIdentifier as string)
  const group = groupChainTurns(input.ownBlogIdentifiers, activePartners, input.activities, rootAuthorIsUser)
  // With several partners on one starter (a group now, or one until a partner was archived out of it),
  // the turn can change with no new post, so a changed turn counts as well as a new post. A hand-set,
  // queued or archived status still waits for a new post, as before.
  const severalPartners = input.branches.filter(branch => branch.partnerBlogIdentifier).length > 1
  for (const branch of input.branches) {
    if (!branch.partnerBlogIdentifier) continue
    const latest = group?.get(branch.partnerBlogIdentifier) ?? latestDirectExchange(input.ownBlogIdentifiers,input.rootBlogIdentifier,branch.partnerBlogIdentifier,input.activities,input.rootAuthorIsUser)
    const turnChanged = severalPartners && latest !== undefined && latest.status !== branch.status
      && (branch.status === 'your_turn' || branch.status === 'their_turn') && branch.statusManualOverrideAt === null && !branch.archivedAt
    if (!latest || latest.activity.postId === branch.latestPostId && !turnChanged) continue
    await apply(branch, latest.activity, latest.status)
    updatedBranchIds.push(branch.id)
  }
  return { updatedBranchIds, detectedActivityCount:input.activities.length }
}
