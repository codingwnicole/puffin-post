-- Writing tools: a writer's favourites, recent history and own names/prompts for the name generator and prompt deck.
-- One table for all three lists; payload is the item as JSON (small, validated by the route). Blank until the writer adds something.
CREATE TABLE writing_tool_items (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  list TEXT NOT NULL CHECK (list IN ('favorite','history','custom')),
  tool TEXT NOT NULL CHECK (tool IN ('name','prompt')),
  item_key TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (workspace_id, user_id, list, tool, item_key)
);
CREATE INDEX writing_tool_items_list ON writing_tool_items(workspace_id, user_id, tool, list, created_at);
