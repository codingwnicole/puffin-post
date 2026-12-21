// The operator is whoever MODERATOR_USER_ID names (a production var or secret). Trim it, so a value pasted
// into `wrangler secret put` with a stray space or newline still matches instead of failing closed.
export function isModerator(userId: string, configuredUserId?: string): boolean {
  const id = configuredUserId?.trim()
  return !!id && userId === id
}

// Audit line for moderator actions, read in Workers Logs. IDs only: never bodies, emails, or tokens.
export const auditModerator = (userId: string, action: string, target: string) =>
  console.info('moderator_action', { userId, action, target, at: new Date().toISOString() })
