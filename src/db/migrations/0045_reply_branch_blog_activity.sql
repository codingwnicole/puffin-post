CREATE TABLE reply_branch_blog_activity (
  workspace_id TEXT NOT NULL,
  reply_branch_id TEXT NOT NULL,
  blog_identifier TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, reply_branch_id, blog_identifier),
  FOREIGN KEY (workspace_id, reply_branch_id) REFERENCES reply_branches(workspace_id, id) ON DELETE CASCADE
) WITHOUT ROWID;

-- The current Tumblr post is the only existing branch record with a reliable
-- publication time. Activity requirements still check connected-blog ownership.
INSERT INTO reply_branch_blog_activity (workspace_id, reply_branch_id, blog_identifier, posted_at)
SELECT b.workspace_id, b.id, LOWER(TRIM(b.last_poster)), strftime('%Y-%m-%dT%H:%M:%fZ', b.last_activity_at)
FROM reply_branches b
JOIN starters s ON s.workspace_id=b.workspace_id AND s.id=b.starter_id
LEFT JOIN partners p ON p.workspace_id=b.workspace_id AND p.id=b.partner_id
WHERE s.source='tumblr' AND s.root_blog_id<>'manual' AND b.latest_post_id IS NOT NULL
  AND TRIM(b.last_poster)<>'' AND unixepoch(b.last_activity_at)>0
  AND LOWER(TRIM(b.last_poster))<>COALESCE(LOWER(TRIM(p.blog_identifier)), '')
  AND EXISTS (SELECT 1 FROM character_blogs cb WHERE cb.workspace_id=s.workspace_id
    AND cb.character_id=s.character_id AND cb.blog_identifier=LOWER(TRIM(b.last_poster)));
