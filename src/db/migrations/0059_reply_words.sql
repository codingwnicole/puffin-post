-- Words in a reply marked "I replied", for writing goals. One row per draft.
-- No foreign key to reply_branches: deleting a thread must not take words off a goal.
CREATE TABLE reply_words (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reply_branch_id TEXT NOT NULL,
  draft_started_at TEXT NOT NULL,
  words INTEGER NOT NULL,
  written_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id, reply_branch_id, draft_started_at)
);
CREATE INDEX reply_words_written ON reply_words(workspace_id, user_id, written_at);
