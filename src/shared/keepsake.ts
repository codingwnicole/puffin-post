/** One post of a thread read live from Tumblr. Never stored. */
export interface ThreadPost {
  blog: string | null; text: string; url: string | null; mine: boolean; gapBefore?: boolean
  /** The writer's words alone, set when their post also carries someone else's: an answered ask. */
  own?: string
}
