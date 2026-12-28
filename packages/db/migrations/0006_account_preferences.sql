SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TABLE app.account_preferences (
  tenant_id uuid NOT NULL REFERENCES app.tenants (id),
  user_id uuid NOT NULL REFERENCES app.users (id),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  PRIMARY KEY (tenant_id, user_id)
);

ALTER TABLE app.account_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.account_preferences FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.account_preferences
  USING (
    tenant_id = app.current_tenant_id()
    AND user_id IN (SELECT owner_user_id FROM app.tenants WHERE id = app.current_tenant_id())
  );

REVOKE ALL ON TABLE app.account_preferences FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.account_preferences FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (theme) ON TABLE app.account_preferences TO slides_app;
  END IF;
END $$;

COMMIT;
