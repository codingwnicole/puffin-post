-- Titles made from character names. Nothing here changes a title that already exists.
-- title_auto 1: kept up to date by the app. 0: the writer's own, or from before this feature.
ALTER TABLE starters ADD COLUMN title_auto INTEGER NOT NULL DEFAULT 0;
-- The names a title would be made of now, and the ones the writer last saw when they kept their own title.
-- title_names_seen is NULL for threads from before this feature that the writer has not reviewed.
ALTER TABLE starters ADD COLUMN title_names TEXT;
ALTER TABLE starters ADD COLUMN title_names_seen TEXT;
-- The writer's short label, shown after the names.
ALTER TABLE starters ADD COLUMN title_label TEXT NOT NULL DEFAULT '';
-- When the first post went up. NULL when Tumblr never told us; the date it was added is used instead.
ALTER TABLE starters ADD COLUMN thread_started_at TEXT;
ALTER TABLE workspaces ADD COLUMN title_joiner TEXT NOT NULL DEFAULT '×';
