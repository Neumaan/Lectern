SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- One row per daily billing run, stored in the Operations tenant. The primary key ensures at most one run
-- per UTC calendar date across restarts and concurrent API instances.
CREATE TABLE app.billing_runs (
  tenant_id uuid NOT NULL,
  run_date date NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  last_cursor_at timestamptz,
  lease_until timestamptz,
  findings_count bigint NOT NULL DEFAULT 0 CHECK (findings_count >= 0),
  PRIMARY KEY (tenant_id, run_date),
  CHECK (completed_at IS NULL OR completed_at >= started_at)
);

ALTER TABLE app.billing_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.billing_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.billing_runs
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

-- Cross-tenant SELECT policies scoped exclusively to the migration owner so the SECURITY DEFINER function
-- below can discover due tenant IDs under FORCE ROW LEVEL SECURITY in Postgres where slides_migrator has no
-- BYPASSRLS. The application role remains strictly confined to its own tenant_isolation policy.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_migrator') THEN
    CREATE POLICY billing_due_scan ON app.subscriptions FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.subscription_terms FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.billing_orders FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.credit_holds FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.credit_grants FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.email_messages FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.tenants FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.users FOR SELECT TO slides_migrator USING (true);
    CREATE POLICY billing_due_scan ON app.pending_plan_changes FOR SELECT TO slides_migrator USING (true);
  END IF;
END $$;

-- Returns distinct tenant IDs with due billing work only. No names, emails, amounts, or billing rows are
-- ever returned across tenant boundaries.
CREATE FUNCTION app.list_due_billing_tenants(
  p_now timestamptz,
  p_open_order_since timestamptz,
  p_limit integer,
  p_after uuid DEFAULT NULL
)
RETURNS TABLE (tenant_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT due.tenant_id
  FROM (
    SELECT sub.tenant_id
    FROM app.subscriptions AS sub
    LEFT JOIN LATERAL (
      SELECT term.ends_at
      FROM app.subscription_terms AS term
      WHERE term.tenant_id = sub.tenant_id AND term.subscription_id = sub.id
      ORDER BY term.ends_at DESC
      LIMIT 1
    ) AS latest ON true
    WHERE (sub.ended_at IS NULL AND (latest.ends_at IS NULL OR latest.ends_at <= p_now))
       OR (sub.ended_at IS NOT NULL AND sub.dodo_status <> 'cancelled')
    UNION
    SELECT o.tenant_id
    FROM app.billing_orders AS o
    WHERE o.status = 'open' AND o.created_at >= p_open_order_since
    UNION
    SELECT h.tenant_id
    FROM app.credit_holds AS h
    WHERE h.status IN ('open', 'unknown') AND h.deadline <= p_now
    UNION
    SELECT em.tenant_id
    FROM app.email_messages AS em
    WHERE em.status = 'pending' AND em.next_attempt_at <= p_now
    UNION
    SELECT g.tenant_id
    FROM app.credit_grants AS g
    WHERE g.source_kind = 'pack'
      AND g.remaining > 0
      AND g.frozen_at IS NULL
      AND g.reversed_at IS NULL
      AND g.expires_at > p_now
    UNION
    SELECT sub.tenant_id
    FROM app.subscriptions AS sub
    JOIN app.tenants AS t ON t.id = sub.tenant_id
    JOIN app.users AS u ON u.id = t.owner_user_id
    WHERE u.status = 'disabled'
      AND sub.ended_at IS NULL
      AND NOT sub.cancel_at_period_end
      AND sub.dodo_status <> 'cancelled'
    UNION
    SELECT sub.tenant_id
    FROM app.subscriptions AS sub
    WHERE sub.ended_at IS NULL AND NOT sub.cancel_at_period_end
    UNION
    SELECT pc.tenant_id
    FROM app.pending_plan_changes AS pc
    WHERE pc.status = 'failed' AND pc.kind IN ('renewal', 'price_change')
  ) AS due
  WHERE p_after IS NULL OR due.tenant_id > p_after
  ORDER BY due.tenant_id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 0), 1000);
$$;

REVOKE ALL ON TABLE app.billing_runs FROM PUBLIC;
REVOKE ALL ON FUNCTION app.list_due_billing_tenants(timestamptz, timestamptz, integer, uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.billing_runs FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (completed_at, last_cursor_at, findings_count, lease_until)
      ON TABLE app.billing_runs TO slides_app;
    REVOKE ALL ON FUNCTION app.list_due_billing_tenants(timestamptz, timestamptz, integer, uuid) FROM slides_app;
    GRANT EXECUTE ON FUNCTION app.list_due_billing_tenants(timestamptz, timestamptz, integer, uuid) TO slides_app;
  END IF;
END $$;

COMMIT;
