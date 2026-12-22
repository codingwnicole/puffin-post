-- Premises the app copied from a thread's opening post, which the writer never edited. Tumblr asks apps not to keep
-- post text over three days, and nothing copies it any more. Anything the writer typed or edited stays.
UPDATE starters SET premise='',premise_source='unresolved',premise_confidence='none',premise_evidence='' WHERE premise_source='root_starter' AND premise_manual_override_at IS NULL;
UPDATE starters SET description='',description_source='unresolved',description_confidence='none',description_evidence='' WHERE description_source='root_starter' AND description_manual_override_at IS NULL;
