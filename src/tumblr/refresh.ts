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

/** Finds the latest direct exchange between a tracked partner and one of the character's blogs. */
export async function refreshStarterBranches(input:RefreshInput, apply:(branch:RefreshBranch, activity:TumblrActivity, status:'your_turn'|'their_turn') => Promise<void>):Promise<RefreshResult> {
  const updatedBranchIds:string[] = []
  for (const branch of input.branches) {
    if (!branch.partnerBlogIdentifier) continue
    const latest = latestDirectExchange(input.ownBlogIdentifiers,input.rootBlogIdentifier,branch.partnerBlogIdentifier,input.activities,input.rootAuthorIsUser)
    if (!latest || latest.activity.postId === branch.latestPostId) continue
    await apply(branch, latest.activity, latest.status)
    updatedBranchIds.push(branch.id)
  }
  return { updatedBranchIds, detectedActivityCount:input.activities.length }
}
