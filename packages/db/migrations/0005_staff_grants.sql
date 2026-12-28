SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TYPE app.staff_permission AS ENUM (
  'config:history', 'config:publish', 'config:rollback', 'config:repair', 'ops:readiness'
);

CREATE TABLE app.staff_grants (
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES app.users (id),
  permission app.staff_permission NOT NULL,
  PRIMARY KEY (tenant_id, user_id, permission)
);

CREATE TABLE app.staff_grant_audit (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES app.users (id),
  permission app.staff_permission NOT NULL,
  action text NOT NULL CHECK (action IN ('grant', 'revoke')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  changed_by name NOT NULL DEFAULT session_user,
  changed_at timestamptz NOT NULL
);

ALTER TABLE app.staff_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.staff_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.staff_grants
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.staff_grant_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.staff_grant_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON app.staff_grant_audit FOR SELECT
  USING (tenant_id = app.current_tenant_id());
CREATE POLICY audit_append ON app.staff_grant_audit FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.staff_grants, app.staff_grant_audit FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.staff_grants, app.staff_grant_audit FROM slides_app;
    GRANT SELECT ON TABLE app.staff_grants TO slides_app;
  END IF;
END $$;

COMMIT;
