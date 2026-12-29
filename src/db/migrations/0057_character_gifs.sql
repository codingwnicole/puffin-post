-- The private gif shelf on a character page. The files live in R2 under object_key; never public.
CREATE TABLE character_gifs (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  character_id TEXT NOT NULL,
  object_key TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  source_url TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, character_id) REFERENCES characters(workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX character_gifs_by_character ON character_gifs (workspace_id, character_id, created_at);
