SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- One row per notice a tenant is owed. The unique key makes queueing the same cause twice a no-op.
CREATE TABLE app.email_messages (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.tenants (id),
  message_key text NOT NULL CHECK (char_length(message_key) BETWEEN 1 AND 200),
  notice text NOT NULL CHECK (char_length(notice) BETWEEN 1 AND 64),
  "values" jsonb NOT NULL CHECK (jsonb_typeof("values") = 'object'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'skipped', 'failed')),
  attempts bigint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  -- While an instance is sending, this is when its claim ends and another instance may try.
  next_attempt_at timestamptz NOT NULL,
  -- Brevo drops a repeat of this key. It changes only after Brevo refused the message.
  send_key uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL,
  settled_at timestamptz,
  UNIQUE (tenant_id, message_key),
  CHECK ((status = 'pending') = (settled_at IS NULL))
);

ALTER TABLE app.email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_messages FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.email_messages
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.email_messages FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.email_messages FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (status, attempts, next_attempt_at, send_key, settled_at)
      ON TABLE app.email_messages TO slides_app;
  END IF;
END $$;

COMMIT;
