SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- Resolution fields on billing mismatches so handled findings leave the owner report
-- with an auditable reason and actor.
ALTER TABLE app.billing_mismatches
  ADD COLUMN resolved_at timestamptz,
  ADD COLUMN resolved_reason text,
  ADD COLUMN resolved_by text;

ALTER TABLE app.billing_mismatches
  ADD CONSTRAINT billing_mismatches_resolved_reason_len
    CHECK (char_length(btrim(resolved_reason)) BETWEEN 1 AND 500) NOT VALID,
  ADD CONSTRAINT billing_mismatches_resolved_by_len
    CHECK (char_length(btrim(resolved_by)) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT billing_mismatches_resolution_consistent
    CHECK (
      (resolved_at IS NULL) = (resolved_reason IS NULL)
      AND (resolved_at IS NULL) = (resolved_by IS NULL)
    ) NOT VALID,
  ADD CONSTRAINT billing_mismatches_resolved_after_found
    CHECK (resolved_at IS NULL OR resolved_at >= found_at) NOT VALID;

-- Allows the runtime role to auto-resolve a mismatch strictly when Dodo and Lectern agree,
-- without granting general UPDATE privileges on app.billing_mismatches.
CREATE FUNCTION app.reconcile_billing_mismatch(
  p_kind text,
  p_dodo_reference text,
  p_resolved_at timestamptz
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  WITH updated AS (
    UPDATE app.billing_mismatches
    SET resolved_at = p_resolved_at,
        resolved_reason = 'reconciled',
        resolved_by = 'system'
    WHERE tenant_id = app.current_tenant_id()
      AND kind = p_kind
      AND dodo_reference = p_dodo_reference
      AND resolved_at IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM updated);
$$;

REVOKE ALL ON FUNCTION app.reconcile_billing_mismatch(text, text, timestamptz) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON FUNCTION app.reconcile_billing_mismatch(text, text, timestamptz) FROM slides_app;
    GRANT EXECUTE ON FUNCTION app.reconcile_billing_mismatch(text, text, timestamptz) TO slides_app;
  END IF;
END $$;

COMMIT;
