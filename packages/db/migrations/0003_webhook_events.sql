SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

CREATE TABLE IF NOT EXISTS app.webhook_events (
  tenant_id uuid NOT NULL,
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 64),
  event_id text NOT NULL CHECK (char_length(event_id) BETWEEN 1 AND 128),
  payload_hash text NOT NULL CHECK (char_length(payload_hash) = 64),
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 128),
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('accepted')),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, provider, event_id)
);

ALTER TABLE app.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.webhook_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.webhook_events
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.webhook_events FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT SELECT, INSERT ON TABLE app.webhook_events TO slides_app;
  END IF;
END $$;

COMMIT;
