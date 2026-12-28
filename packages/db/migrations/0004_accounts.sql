SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- Accounts. The migration role owns these tables and both functions. Row-level security is forced,
-- so tenant_isolation limits every role to app.tenant_id and its owner. account_directory, for the
-- owning role (CURRENT_USER here), lets the SECURITY DEFINER functions resolve a provider subject
-- before any tenant context exists. slides_app gets SELECT on app.users and app.tenants, nothing on
-- app.identity_links and EXECUTE on only the two functions. PUBLIC gets nothing.

CREATE TABLE IF NOT EXISTS app.users (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  terms_version text CHECK (terms_version IS NULL OR char_length(terms_version) BETWEEN 1 AND 64),
  terms_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL))
);

CREATE TABLE IF NOT EXISTS app.tenants (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_user_id uuid NOT NULL UNIQUE REFERENCES app.users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.identity_links (
  provider text NOT NULL CHECK (provider IN ('clerk')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
  user_id uuid NOT NULL REFERENCES app.users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);

ALTER TABLE app.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.users FORCE ROW LEVEL SECURITY;
ALTER TABLE app.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE app.identity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.identity_links FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.tenants
  USING (id = app.current_tenant_id())
  WITH CHECK (id = app.current_tenant_id());
CREATE POLICY tenant_isolation ON app.users
  USING (id IN (SELECT owner_user_id FROM app.tenants WHERE id = app.current_tenant_id()));
CREATE POLICY account_directory ON app.users TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY account_directory ON app.tenants TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY account_directory ON app.identity_links TO CURRENT_USER USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.resolve_account(p_provider text, p_subject text)
RETURNS TABLE (user_id uuid, tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT link.user_id, tenant.id FROM app.identity_links AS link
  JOIN app.tenants AS tenant ON tenant.owner_user_id = link.user_id
  WHERE link.provider = p_provider AND link.subject = p_subject
$$;

-- The advisory lock serializes first provisioning per subject. A waiter resolves the committed
-- account afterwards, because each statement in READ COMMITTED takes a new snapshot.
CREATE OR REPLACE FUNCTION app.provision_account(
  p_provider text, p_subject text, p_terms_version text, p_accepted_at timestamptz
)
RETURNS TABLE (user_id uuid, tenant_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  new_user uuid;
  new_tenant uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('account:' || p_provider || ':' || p_subject, 0));
  RETURN QUERY SELECT existing.user_id, existing.tenant_id
    FROM app.resolve_account(p_provider, p_subject) AS existing;
  IF FOUND THEN RETURN; END IF;
  INSERT INTO app.users (terms_version, terms_accepted_at)
    VALUES (p_terms_version, CASE WHEN p_terms_version IS NULL THEN NULL ELSE p_accepted_at END)
    RETURNING id INTO new_user;
  INSERT INTO app.tenants (owner_user_id) VALUES (new_user) RETURNING id INTO new_tenant;
  INSERT INTO app.identity_links (provider, subject, user_id) VALUES (p_provider, p_subject, new_user);
  RETURN QUERY SELECT new_user, new_tenant;
END
$$;

REVOKE ALL ON TABLE app.users, app.tenants, app.identity_links FROM PUBLIC;
REVOKE ALL ON FUNCTION app.resolve_account(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.provision_account(text, text, text, timestamptz) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.users, app.tenants, app.identity_links FROM slides_app;
    GRANT SELECT ON TABLE app.users, app.tenants TO slides_app;
    GRANT EXECUTE ON FUNCTION app.resolve_account(text, text) TO slides_app;
    GRANT EXECUTE ON FUNCTION app.provision_account(text, text, text, timestamptz) TO slides_app;
  END IF;
END $$;

COMMIT;
