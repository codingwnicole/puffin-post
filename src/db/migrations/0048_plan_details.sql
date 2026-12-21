-- Planner idea fields (role, traits, species, age, ...) as one JSON object,
-- so adding a field later is a frontend change, not a migration.
ALTER TABLE character_plans ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
