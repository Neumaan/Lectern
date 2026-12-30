SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- The Dodo customer being created for an account: the key that makes a retry safe, the address sent with it, and
-- when. An account needs one customer, so this lives beside `dodo_customer_id` and is cleared once that is known.
-- `NOT VALID` skips only the check of existing rows, and every one of them has all three columns empty.
ALTER TABLE app.billing_accounts
  ADD COLUMN customer_request_key uuid,
  ADD COLUMN customer_request_address text CHECK (char_length(customer_request_address) BETWEEN 1 AND 320),
  ADD COLUMN customer_requested_at timestamptz,
  ADD CONSTRAINT billing_accounts_customer_request_complete CHECK (
    num_nonnulls(customer_request_key, customer_request_address, customer_requested_at) IN (0, 3)
  ) NOT VALID;

-- What was offered for a plan, a pack or an upgrade, stored before Dodo is asked for anything. The terms never
-- change, so the application role cannot update them.
CREATE TABLE app.billing_orders (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  request_key uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('plan', 'pack', 'upgrade')),
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 1 AND 255),
  interval_months bigint CHECK (interval_months > 0),
  valid_days bigint CHECK (valid_days > 0),
  usd_cents bigint NOT NULL CHECK (usd_cents > 0),
  tax_included boolean NOT NULL,
  credits bigint NOT NULL CHECK (credits > 0),
  dodo_product_id text NOT NULL CHECK (char_length(dodo_product_id) BETWEEN 1 AND 255),
  settings_version bigint NOT NULL CHECK (settings_version >= 0),
  -- The Idempotency-Key of the one change this order makes in Dodo: opening a checkout or changing a plan.
  dodo_request_key uuid NOT NULL DEFAULT gen_random_uuid(),
  dodo_session_id text UNIQUE CHECK (char_length(dodo_session_id) BETWEEN 1 AND 255),
  checkout_url text CHECK (char_length(checkout_url) BETWEEN 1 AND 2048),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'closed')),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, request_key),
  CHECK (expires_at > created_at),
  CHECK (CASE WHEN kind = 'pack' THEN interval_months IS NULL ELSE interval_months IS NOT NULL END),
  CHECK ((kind = 'pack') = (valid_days IS NOT NULL)),
  CHECK ((dodo_session_id IS NULL) = (checkout_url IS NULL)),
  CHECK ((status = 'open') = (settled_at IS NULL))
);
CREATE INDEX billing_orders_open ON app.billing_orders (tenant_id, created_at) WHERE status = 'open';

ALTER TABLE app.billing_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.billing_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.billing_orders
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.billing_orders FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.billing_orders FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (dodo_session_id, checkout_url, status, settled_at)
      ON TABLE app.billing_orders TO slides_app;
    GRANT UPDATE (customer_request_key, customer_request_address, customer_requested_at)
      ON TABLE app.billing_accounts TO slides_app;
  END IF;
END $$;

COMMIT;
