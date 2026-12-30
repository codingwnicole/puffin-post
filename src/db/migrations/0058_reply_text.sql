ALTER TABLE reply_branches ADD COLUMN draft_text TEXT NOT NULL DEFAULT '';
ALTER TABLE reply_branches ADD COLUMN draft_saved_at TEXT;
ALTER TABLE reply_branches ADD COLUMN draft_started_at TEXT;
