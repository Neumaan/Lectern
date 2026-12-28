SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- No CHECK constraint on personal_instructions: the maximum length is a runtime setting validated on write.
ALTER TABLE app.account_preferences
  ADD COLUMN personal_instructions text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT UPDATE (theme, deck_language, regional_locale, time_zone, personal_instructions)
      ON TABLE app.account_preferences TO slides_app;
  END IF;
END $$;

COMMIT;
