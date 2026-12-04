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

function isOwnReplyToPartner(activity: TumblrActivity, ownBlogs: ReadonlySet<string>, partnerBlog: string, rootBlog: string) {
  return activity.parentBlogIdentifier === partnerBlog && ownBlogs.has(activity.blogIdentifier)
    && (!ownBlogs.has(partnerBlog) || (partnerBlog === rootBlog && activity.blogIdentifier !== partnerBlog))
}

export function latestOwnReplies(input: {
  ownedBlogs: ReadonlySet<string>
  assignedBlogs: ReadonlySet<string>
  rootBlog: string
  partnerBlog: string
  activities: TumblrActivity[]
}) {
  const latest = new Map<string, string>()
  for (const activity of input.activities) {
    if (!input.assignedBlogs.has(activity.blogIdentifier) || !isOwnReplyToPartner(activity, input.ownedBlogs, input.partnerBlog, input.rootBlog)) continue
    // Tumblr notes without a publication timestamp are represented at the epoch.
    if (activity.timestamp <= '1970-01-01T00:00:00.000Z') continue
    const previous = latest.get(activity.blogIdentifier)
    if (!previous || activity.timestamp > previous) latest.set(activity.blogIdentifier, activity.timestamp)
  }
  return latest
}

export function latestDirectExchange(ownBlogIdentifiers:string[], rootBlogIdentifier:string, partnerBlogIdentifier:string, activities:TumblrActivity[], rootAuthorIsUser = ownBlogIdentifiers.includes(rootBlogIdentifier)) {
  const ownBlogs = new Set(ownBlogIdentifiers)
  let latest: { activity:TumblrActivity; status:'your_turn'|'their_turn' } | undefined
  for (const activity of [...activities].sort((left,right) => left.timestamp.localeCompare(right.timestamp))) {
    const isPartnerActivity = activity.blogIdentifier === partnerBlogIdentifier
    const parent = activity.parentBlogIdentifier ?? ''
    // A partner reblogging from you (or from your root) means their turn is over; you owe the next reply.
    if (isPartnerActivity && (ownBlogs.has(parent) || parent === rootBlogIdentifier && rootAuthorIsUser)) latest = { activity, status:'your_turn' }
    // An owned partner blog is ambiguous unless a different owned blog replied to its root.
    if (isOwnReplyToPartner(activity, ownBlogs, partnerBlogIdentifier, rootBlogIdentifier)) latest = { activity, status:'their_turn' }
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
