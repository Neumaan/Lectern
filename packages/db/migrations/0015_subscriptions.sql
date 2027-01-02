SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- What Dodo last said about each payment. `order_id` is the order whose references Dodo sent back with it.
CREATE TABLE app.payments (
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  dodo_payment_id text NOT NULL UNIQUE CHECK (char_length(dodo_payment_id) BETWEEN 1 AND 200),
  order_id uuid NOT NULL,
  dodo_subscription_id text CHECK (char_length(dodo_subscription_id) BETWEEN 1 AND 200),
  -- Whole minor units of `currency`, tax included.
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  tax_cents bigint CHECK (tax_cents BETWEEN 0 AND total_cents),
  currency text NOT NULL CHECK (char_length(currency) = 3),
  status text NOT NULL CHECK (char_length(status) BETWEEN 1 AND 64),
  refund_status text CHECK (refund_status IN ('partial', 'full')),
  dispute_status text CHECK (char_length(dispute_status) BETWEEN 1 AND 64),
  charged_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, dodo_payment_id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES app.billing_orders (tenant_id, id)
);
CREATE INDEX payments_order ON app.payments (tenant_id, order_id);

-- `ended_at` is set once Dodo can no longer charge the subscription and its paid period is over. Until then the
-- subscription is live, and an account has at most one.
CREATE TABLE app.subscriptions (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  order_id uuid NOT NULL,
  dodo_subscription_id text NOT NULL UNIQUE CHECK (char_length(dodo_subscription_id) BETWEEN 1 AND 200),
  dodo_status text NOT NULL CHECK (char_length(dodo_status) BETWEEN 1 AND 64),
  cancel_at_period_end boolean NOT NULL,
  created_at timestamptz NOT NULL,
  ended_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, order_id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES app.billing_orders (tenant_id, id)
);
CREATE UNIQUE INDEX subscriptions_live ON app.subscriptions (tenant_id) WHERE ended_at IS NULL;

-- What the customer agreed to for one paid period, and the payment that paid for it.
CREATE TABLE app.subscription_terms (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  subscription_id uuid NOT NULL,
  dodo_payment_id text NOT NULL,
  plan_key text NOT NULL CHECK (char_length(plan_key) BETWEEN 1 AND 255),
  interval_months bigint NOT NULL CHECK (interval_months > 0),
  usd_cents bigint NOT NULL CHECK (usd_cents > 0),
  tax_included boolean NOT NULL,
  monthly_credits bigint NOT NULL CHECK (monthly_credits > 0),
  dodo_product_id text NOT NULL CHECK (char_length(dodo_product_id) BETWEEN 1 AND 255),
  settings_version bigint NOT NULL CHECK (settings_version >= 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, dodo_payment_id),
  FOREIGN KEY (tenant_id, subscription_id) REFERENCES app.subscriptions (tenant_id, id),
  FOREIGN KEY (tenant_id, dodo_payment_id) REFERENCES app.payments (tenant_id, dodo_payment_id),
  CHECK (ends_at > starts_at),
  -- Comparing two UUIDs here would need the btree_gist extension. A range that holds only the UUID's 64-bit hash
  -- compares them with what Postgres has built in.
  CONSTRAINT subscription_terms_no_overlap EXCLUDE USING gist (
    int8range(uuid_hash_extended(subscription_id, 0), uuid_hash_extended(subscription_id, 0), '[]') WITH &&,
    tstzrange(starts_at, ends_at) WITH &&
  )
);

-- What the project owner must look at, kept in the Operations tenant. A finding is stored once, however often a
-- sync meets it.
CREATE TABLE app.billing_mismatches (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL,
  kind text NOT NULL CHECK (char_length(kind) BETWEEN 1 AND 64),
  dodo_reference text NOT NULL CHECK (char_length(dodo_reference) BETWEEN 1 AND 200),
  account_tenant_id uuid,
  found_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, kind, dodo_reference)
);

ALTER TABLE app.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.payments
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.subscriptions
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.subscription_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.subscription_terms FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.subscription_terms
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.billing_mismatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.billing_mismatches FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.billing_mismatches
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.payments, app.subscriptions, app.subscription_terms, app.billing_mismatches FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.payments, app.subscriptions, app.subscription_terms, app.billing_mismatches
      FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (total_cents, tax_cents, status, refund_status, dispute_status)
      ON TABLE app.payments TO slides_app;
    GRANT SELECT, INSERT, UPDATE (dodo_status, cancel_at_period_end, ended_at)
      ON TABLE app.subscriptions TO slides_app;
    GRANT SELECT, INSERT ON TABLE app.subscription_terms, app.billing_mismatches TO slides_app;
  END IF;
END $$;

COMMIT;
