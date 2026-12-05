-- Tumblr's permanent id for a partner's blog. Names change (RP blogs rename
-- often); the uuid lets sync follow a renamed partner instead of losing the
-- branch. Learned from thread notes; nullable until first seen.
ALTER TABLE partners ADD COLUMN blog_uuid TEXT;
