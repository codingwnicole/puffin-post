-- Existing delivery rows represent reminders the previous scheduler treated
-- as sent. New rows use a leased pending claim before sending push.
ALTER TABLE rp_activity_requirement_deliveries
  ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'delivered'
  CHECK (delivery_status IN ('pending','delivered'));

ALTER TABLE rp_activity_requirement_deliveries
  ADD COLUMN claim_token TEXT;
