-- Clearing old previews runs every 30 minutes and read every thread on the site to find them.
CREATE INDEX branches_preview_read_at ON reply_branches(COALESCE(latest_reply_read_at,'')) WHERE latest_reply_excerpt IS NOT NULL;
-- Deleting a note, character or plan looks up its children by these columns alone.
CREATE INDEX reply_draft_characters_by_draft ON reply_draft_characters(draft_id);
CREATE INDEX reply_draft_characters_by_character ON reply_draft_characters(character_id);
CREATE INDEX character_plan_resources_by_plan ON character_plan_resources(plan_id);
