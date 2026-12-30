-- Going away: counts read zero and pushes stop until away_until. Both are ISO timestamps, kept after returning.
ALTER TABLE notification_preferences ADD COLUMN away_since TEXT;
ALTER TABLE notification_preferences ADD COLUMN away_until TEXT;
