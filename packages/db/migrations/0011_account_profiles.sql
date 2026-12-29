SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- Separate table from app.account_preferences so seeding or editing a display name never creates
-- a preferences row or overrides browser-default deck language, regional locale or time zone.
CREATE TABLE app.account_profiles (
  tenant_id uuid NOT NULL REFERENCES app.tenants (id),
  user_id uuid NOT NULL REFERENCES app.users (id),
  display_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

ALTER TABLE app.account_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.account_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.account_profiles
  USING (
    tenant_id = app.current_tenant_id()
    AND user_id IN (SELECT owner_user_id FROM app.tenants WHERE id = app.current_tenant_id())
  );

REVOKE ALL ON TABLE app.account_profiles FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.account_profiles FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (display_name, updated_at) ON TABLE app.account_profiles TO slides_app;
  END IF;
END $$;

COMMIT;
