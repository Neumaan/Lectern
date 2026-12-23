SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TABLE IF NOT EXISTS app.config_versions (
  tenant_id uuid NOT NULL,
  version bigint NOT NULL CHECK (version > 0),
  schema_version bigint NOT NULL CHECK (schema_version > 0),
  payload jsonb NOT NULL,
  actor_id uuid NOT NULL,
  source_version bigint CHECK (source_version IS NULL OR source_version > 0),
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500),
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version)
);

ALTER TABLE app.config_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.config_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.config_versions
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

CREATE TABLE IF NOT EXISTS app.config_state (
  tenant_id uuid PRIMARY KEY,
  active_version bigint NOT NULL CHECK (active_version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, active_version) REFERENCES app.config_versions (tenant_id, version)
);

ALTER TABLE app.config_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.config_state FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.config_state
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

CREATE TABLE IF NOT EXISTS app.config_audit (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tenant_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('publish', 'rollback')),
  actor_id uuid NOT NULL,
  previous_version bigint CHECK (previous_version IS NULL OR previous_version > 0),
  resulting_version bigint NOT NULL CHECK (resulting_version > 0),
  source_version bigint CHECK (source_version IS NULL OR source_version > 0),
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, resulting_version) REFERENCES app.config_versions (tenant_id, version)
);

ALTER TABLE app.config_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.config_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.config_audit
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

CREATE TABLE IF NOT EXISTS app.config_receipts (
  tenant_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('publish', 'rollback')),
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 128),
  request_hash text NOT NULL CHECK (char_length(request_hash) = 64),
  previous_version bigint CHECK (previous_version IS NULL OR previous_version > 0),
  resulting_version bigint NOT NULL CHECK (resulting_version > 0),
  source_version bigint CHECK (source_version IS NULL OR source_version > 0),
  delivery_status text NOT NULL CHECK (delivery_status IN ('pending', 'delivered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, operation, idempotency_key),
  FOREIGN KEY (tenant_id, resulting_version) REFERENCES app.config_versions (tenant_id, version)
);

ALTER TABLE app.config_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.config_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.config_receipts
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.config_versions, app.config_state, app.config_audit, app.config_receipts FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT SELECT, INSERT ON TABLE app.config_versions, app.config_audit TO slides_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE app.config_state, app.config_receipts TO slides_app;
  END IF;
END $$;

COMMIT;
