SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TABLE app.unfinished_briefs (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants (id),
  user_id uuid NOT NULL REFERENCES app.users (id),
  text text NOT NULL CHECK (char_length(text) <= 100000),
  version bigint GENERATED ALWAYS AS IDENTITY CHECK (version > 0),
  saved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > saved_at)
);

CREATE TABLE app.creation_guidance (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants (id),
  user_id uuid NOT NULL REFERENCES app.users (id),
  dismissed boolean NOT NULL,
  first_creation_opened boolean NOT NULL DEFAULT false
);

ALTER TABLE app.unfinished_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.unfinished_briefs FORCE ROW LEVEL SECURITY;
ALTER TABLE app.creation_guidance ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.creation_guidance FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.unfinished_briefs
  USING (tenant_id = app.current_tenant_id()
    AND user_id IN (SELECT owner_user_id FROM app.tenants WHERE id = app.current_tenant_id()));
CREATE POLICY tenant_isolation ON app.creation_guidance
  USING (tenant_id = app.current_tenant_id()
    AND user_id IN (SELECT owner_user_id FROM app.tenants WHERE id = app.current_tenant_id()));

REVOKE ALL ON TABLE app.unfinished_briefs, app.creation_guidance FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT SELECT, INSERT, DELETE, UPDATE (text, version, saved_at, expires_at) ON app.unfinished_briefs TO slides_app;
    GRANT USAGE ON SEQUENCE app.unfinished_briefs_version_seq TO slides_app;
    GRANT SELECT, INSERT, UPDATE (dismissed, first_creation_opened) ON app.creation_guidance TO slides_app;
  END IF;
END $$;

COMMIT;
