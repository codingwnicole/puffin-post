// A small in-memory Tumblr used to drive the real import and sync code with
// many blogs, sideblogs and parallel RP threads. It answers the four API calls
// the app makes (posts?id=, notes, notifications, user/info) in the shapes
// Tumblr's v2 API uses, so the client code under test parses real-looking data.

export type SimPost = {
  blog: string; id: string; parentId: string | null; text: string; tags: string[]; t: number
  /** How much of the reblog trail this reply kept. RPers often trim it. */
  trail: 'full' | 'parent' | 'none'
}

type Blog = { name: string; uuid: string }

export class TumblrSim {
  posts = new Map<string, SimPost>()
  /** Every blog that exists, by its permanent uuid. Renaming changes only the name. */
  blogs = new Map<string, Blog>()
  /** The signed-in account's blogs, first is primary. */
  accountBlogs: string[] = []
  calls: string[] = []
  /** Posts removed from their blog: still an ancestor in later trails, but no longer readable by id. */
  private deleted = new Set<string>()
  /** Blogs that no longer exist. Tumblr keeps their words in trails as a "broken" item with no blog or post id. */
  private broken = new Set<string>()
  private nextId = 900_000
  private clock = 1_790_000_000

  blog(name: string): Blog {
    for (const blog of this.blogs.values()) if (blog.name === name) return blog
    const blog = { name, uuid: `t:${name}-uuid` }
    this.blogs.set(blog.uuid, blog)
    return blog
  }
  account(...names: string[]) { this.accountBlogs = names.map(name => this.blog(name).uuid) }
  rename(oldName: string, newName: string) {
    const blog = this.blog(oldName)
    blog.name = newName
    // Posts keep pointing at the blog; Tumblr serves them under the new name.
    for (const post of this.posts.values()) if (post.blog === oldName) post.blog = newName
  }
  delete(id: string) { this.deleted.add(id) }
  breakTrail(blogName: string) { this.broken.add(blogName) }
  tick(seconds = 3600) { this.clock += seconds; return this.clock }

  start(blog: string, text: string, tags: string[] = []): string {
    this.blog(blog)
    const id = String(this.nextId++)
    this.posts.set(id, { blog, id, parentId: null, text, tags, t: this.tick(), trail: 'full' })
    return id
  }
  reply(blog: string, parentId: string, text: string, opts: { tags?: string[]; trail?: SimPost['trail'] } = {}): string {
    this.blog(blog)
    if (!this.posts.has(parentId)) throw new Error(`no parent ${parentId}`)
    const id = String(this.nextId++)
    this.posts.set(id, { blog, id, parentId, text, tags: opts.tags ?? [], t: this.tick(), trail: opts.trail ?? 'full' })
    return id
  }
  url(id: string) { const post = this.posts.get(id)!; return `https://www.tumblr.com/${post.blog}/${id}` }

  ancestors(id: string): SimPost[] {
    const chain: SimPost[] = []
    let current = this.posts.get(id)?.parentId ?? null
    while (current) { const post = this.posts.get(current)!; chain.unshift(post); current = post.parentId }
    return chain
  }
  root(id: string): SimPost { return this.ancestors(id)[0] ?? this.posts.get(id)! }
  private uuidOf(name: string) { return this.blog(name).uuid }

  npf(post: SimPost) {
    const chain = this.ancestors(post.id)
    const kept = post.trail === 'full' ? chain : post.trail === 'parent' ? chain.slice(-1) : []
    const parent = chain.at(-1)
    const root = chain[0]
    return {
      object_type: 'post', type: 'blocks', blog_name: post.blog, blog: { name: post.blog, uuid: this.uuidOf(post.blog) },
      id_string: post.id, id: Number(post.id), timestamp: post.t, tags: post.tags,
      post_url: `https://www.tumblr.com/${post.blog}/${post.id}`,
      content: post.text ? [{ type: 'text', text: post.text }] : [{ type: 'image', media: [{ url: 'https://64.media.tumblr.com/x.gif' }] }],
      ...(parent ? { reblogged_from_id: parent.id, reblogged_from_name: parent.blog, reblogged_from_uuid: this.uuidOf(parent.blog),
        reblogged_root_id: root.id, reblogged_root_name: root.blog, reblogged_root_uuid: this.uuidOf(root.blog) } : {}),
      trail: kept.map(item => this.broken.has(item.blog) ? { broken_blog_name: item.blog, content: item.text ? [{ type: 'text', text: item.text }] : [] } : ({ blog: { name: item.blog, uuid: this.uuidOf(item.blog) }, post: { id: item.id }, content: item.text ? [{ type: 'text', text: item.text }] : [] })),
    }
  }

  /** All reblogs in the thread, newest first, as Tumblr's notes endpoint returns them (notes are shared by the whole reblog tree). */
  notes(id: string) {
    const rootId = this.root(id).id
    return [...this.posts.values()].filter(post => post.parentId && this.root(post.id).id === rootId)
      .sort((a, b) => b.t - a.t)
      .map(post => ({ type: 'reblog', timestamp: post.t, blog_name: post.blog, blog_uuid: this.uuidOf(post.blog), post_id: post.id,
        reblog_parent_blog_name: this.posts.get(post.parentId!)!.blog, tags: post.tags }))
  }

  notifications(blogName: string) {
    return [...this.posts.values()].filter(post => post.parentId && this.posts.get(post.parentId)!.blog === blogName && post.blog !== blogName)
      .sort((a, b) => b.t - a.t)
      .map(post => ({ id: `n${post.id}`, type: 'reblog_with_content', timestamp: post.t, from_tumblelog_name: post.blog, from_tumblelog_uuid: this.uuidOf(post.blog),
        target_tumblelog_name: blogName, post_id: post.id, target_post_id: post.parentId, added_text: post.text }))
  }

  private exists(identifier: string) {
    const bare = identifier.replace(/\.tumblr\.com$/, '')
    if (bare.startsWith('t:')) return this.blogs.get(bare)?.name ?? null
    for (const blog of this.blogs.values()) if (blog.name === bare) return blog.name
    return null
  }

  fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input))
    if (url.hostname !== 'api.tumblr.com') return new Response('ok', { status: 201 })
    this.calls.push(url.pathname + url.search)
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.pathname === '/v2/user/info') {
      return json({ response: { user: { name: this.blogs.get(this.accountBlogs[0])?.name, blogs: this.accountBlogs.map((uuid, index) => ({ name: this.blogs.get(uuid)!.name, uuid, primary: index === 0 })) } } })
    }
    const match = /^\/v2\/blog\/([^/]+)\/(posts|notes|notifications)$/.exec(url.pathname)
    if (!match) return json({ meta: { status: 404 } }, 404)
    const blogName = this.exists(decodeURIComponent(match[1]))
    if (!blogName) return json({ meta: { status: 404, msg: 'Not Found' } }, 404)
    if (match[2] === 'posts') {
      const post = this.posts.get(url.searchParams.get('id') ?? '')
      if (!post || post.blog !== blogName || this.deleted.has(post.id)) return json({ meta: { status: 404 } }, 404)
      return json({ response: { posts: [this.npf(post)] } })
    }
    if (match[2] === 'notes') {
      const post = this.posts.get(url.searchParams.get('id') ?? '')
      if (!post || post.blog !== blogName) return json({ meta: { status: 404 } }, 404)
      return json({ response: { notes: this.notes(post.id) } })
    }
    return json({ response: { notifications: this.notifications(blogName) } })
  }
}
