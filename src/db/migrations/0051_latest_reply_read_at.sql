-- When the stored preview was last read from Tumblr, which asks apps not to keep post text over three days
-- without reading it again. Existing previews count from the reply itself: they can't have been read before it.
ALTER TABLE reply_branches ADD COLUMN latest_reply_read_at TEXT;
UPDATE reply_branches SET latest_reply_read_at=last_activity_at WHERE latest_reply_excerpt IS NOT NULL;
