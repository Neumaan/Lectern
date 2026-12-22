SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TABLE IF NOT EXISTS app.tenant (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app.tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenant FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.tenant
  USING (id = app.current_tenant_id())
  WITH CHECK (id = app.current_tenant_id());

CREATE TABLE IF NOT EXISTS app.tenant_fixture (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  content text NOT NULL,
  UNIQUE (tenant_id, id)
);

ALTER TABLE app.tenant_fixture ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenant_fixture FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.tenant_fixture
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

CREATE TABLE IF NOT EXISTS app.tenant_fixture_child (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tenant_id uuid NOT NULL,
  fixture_id uuid NOT NULL,
  FOREIGN KEY (tenant_id, fixture_id) REFERENCES app.tenant_fixture (tenant_id, id),
  UNIQUE (tenant_id, id)
);

ALTER TABLE app.tenant_fixture_child ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenant_fixture_child FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.tenant_fixture_child
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

COMMIT;
