SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- No CHECK constraint on display_name: the maximum length is a runtime setting validated on write.
ALTER TABLE app.account_preferences
  ADD COLUMN display_name text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT UPDATE (theme, deck_language, regional_locale, time_zone, personal_instructions, display_name)
      ON TABLE app.account_preferences TO slides_app;
  END IF;
END $$;

COMMIT;
