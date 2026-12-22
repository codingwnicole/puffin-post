-- "Story so far": one running summary per reply branch. No row means nothing has been written yet;
-- what is due is worked out by comparing last_post_id with the branch, so there is no queue table.
CREATE TABLE thread_summaries (
  workspace_id TEXT NOT NULL,
  reply_branch_id TEXT NOT NULL,
  card TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  last_post_id TEXT,
  last_post_at TEXT,
  post_count INTEGER NOT NULL DEFAULT 0,
  -- 1 when a post in the chain could not be read (deleted, private, or cut from the reblog).
  gaps INTEGER NOT NULL DEFAULT 0,
  -- Model and prompt version that wrote it, e.g. "@cf/…#1". NULL when the writer wrote it themselves.
  method TEXT,
  -- Set when the writer edits it. Automatic updates never touch a row with edited_at.
  edited_at TEXT,
  -- 1 when the writer removed the summary: keep it off for this thread.
  off INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_error TEXT,
  updated_at TEXT,
  PRIMARY KEY (workspace_id, reply_branch_id),
  FOREIGN KEY (workspace_id, reply_branch_id) REFERENCES reply_branches(workspace_id, id) ON DELETE CASCADE
) WITHOUT ROWID;

-- Off until the writer turns it on, because posts (a partner's too) are read by a hosted model.
ALTER TABLE workspaces ADD COLUMN summaries_on INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rp_groups ADD COLUMN summaries_off INTEGER NOT NULL DEFAULT 0;

-- App-wide daily spend against the free Workers AI allowance. Holds no user data.
CREATE TABLE summary_usage (day TEXT PRIMARY KEY, neurons INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
