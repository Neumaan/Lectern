SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- One pending plan change per subscription: an immediate upgrade awaiting confirmation or payment, a downgrade
-- or shorter interval scheduled for the next renewal, or a price change scheduled for the next renewal.
CREATE TABLE app.pending_plan_changes (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  subscription_id uuid NOT NULL,
  order_id uuid,
  kind text NOT NULL CHECK (kind IN ('upgrade', 'renewal', 'price_change')),
  target_plan_key text NOT NULL CHECK (char_length(target_plan_key) BETWEEN 1 AND 255),
  target_interval_months bigint NOT NULL CHECK (target_interval_months > 0),
  target_usd_cents bigint NOT NULL CHECK (target_usd_cents > 0),
  target_tax_included boolean NOT NULL,
  target_monthly_credits bigint NOT NULL CHECK (target_monthly_credits > 0),
  target_dodo_product_id text NOT NULL CHECK (char_length(target_dodo_product_id) BETWEEN 1 AND 255),
  target_settings_version bigint NOT NULL CHECK (target_settings_version >= 0),
  effective_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'requires_action', 'failed', 'cancelled')),
  -- The Idempotency-Key sent to Dodo when applying or scheduling this change.
  dodo_request_key uuid NOT NULL DEFAULT gen_random_uuid(),
  action_url text CHECK (char_length(action_url) BETWEEN 1 AND 2048),
  dodo_payment_id text CHECK (char_length(dodo_payment_id) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, subscription_id),
  FOREIGN KEY (tenant_id, subscription_id) REFERENCES app.subscriptions (tenant_id, id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES app.billing_orders (tenant_id, id),
  CHECK (kind <> 'upgrade' OR order_id IS NOT NULL),
  CHECK ((status = 'requires_action') = (action_url IS NOT NULL)),
  CHECK (updated_at >= created_at)
);
CREATE INDEX pending_plan_changes_effective ON app.pending_plan_changes (tenant_id, effective_at)
  WHERE status IN ('pending', 'requires_action');

ALTER TABLE app.pending_plan_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.pending_plan_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.pending_plan_changes
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.pending_plan_changes FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.pending_plan_changes FROM slides_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.pending_plan_changes TO slides_app;
    -- Immediate upgrades shorten the superseded active term's end date so the new term does not overlap it.
    GRANT UPDATE (ends_at) ON TABLE app.subscription_terms TO slides_app;
  END IF;
END $$;

COMMIT;
