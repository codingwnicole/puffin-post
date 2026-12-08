-- Writing goals: a per-workspace word goal for a rolling window, plus per-sprint progress.
-- Reply prose stays private in the browser; only totals and goals are stored here.
CREATE TABLE writing_goals (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_words INTEGER NOT NULL CHECK (target_words > 0),
  window TEXT NOT NULL CHECK (window IN ('day','week','month')),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (workspace_id, user_id, window, active)
);
CREATE INDEX writing_goals_workspace ON writing_goals(workspace_id, user_id, active, window);

-- Sprint goals: a goal attached to an individual saved sprint (overrides the per-window goal for that sprint).
-- writing_sprints primary key is (workspace_id, id), so this references that composite key.
CREATE TABLE writing_sprint_goals (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sprint_id TEXT NOT NULL,
  target_words INTEGER NOT NULL CHECK (target_words > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (workspace_id, user_id, sprint_id),
  FOREIGN KEY (workspace_id, sprint_id) REFERENCES writing_sprints(workspace_id, id) ON DELETE CASCADE
);
