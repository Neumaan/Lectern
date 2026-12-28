SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- No CHECK constraint on deck_language: the offered list is a runtime setting validated on write.
ALTER TABLE app.account_preferences
  ADD COLUMN deck_language text NOT NULL DEFAULT 'en-US',
  ADD COLUMN regional_locale text NOT NULL DEFAULT 'en-US',
  ADD COLUMN time_zone text NOT NULL DEFAULT 'UTC';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT UPDATE (theme, deck_language, regional_locale, time_zone) ON TABLE app.account_preferences TO slides_app;
  END IF;
END $$;

COMMIT;
