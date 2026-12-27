-- A finished thread is an archived thread the writer completed. It keeps archived=1 so every
-- reminder, count and your-turn query already skips it; finished_at only sorts it into its own archive section.
ALTER TABLE starters ADD COLUMN finished_at TEXT;
