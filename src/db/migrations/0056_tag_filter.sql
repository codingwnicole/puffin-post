-- Which tags Home's filter offers. Existing tags stay in it; tags imported from now on start outside it.
ALTER TABLE tags ADD COLUMN in_filter INTEGER NOT NULL DEFAULT 0;
UPDATE tags SET in_filter=1;
