SET lock_timeout = '1s';
SET statement_timeout = '5s';

CREATE INDEX CONCURRENTLY IF NOT EXISTS tenant_fixture_tenant_version_idx
  ON app.tenant_fixture (tenant_id, version);
