SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

-- One row per tenant. Every balance change locks it first, so changes to one account run one at a time.
CREATE TABLE app.billing_accounts (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants (id),
  dodo_customer_id text UNIQUE CHECK (char_length(dodo_customer_id) BETWEEN 1 AND 255),
  notice_address text CHECK (char_length(notice_address) BETWEEN 1 AND 320),
  last_read_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.credit_grants (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  source_kind text NOT NULL CHECK (source_kind IN ('plan', 'upgrade', 'pack', 'correction')),
  source_key text NOT NULL CHECK (char_length(source_key) BETWEEN 1 AND 255),
  amount bigint NOT NULL CHECK (amount > 0),
  remaining bigint NOT NULL CHECK (remaining >= 0),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  frozen_at timestamptz,
  reversed_at timestamptz,
  dodo_payment_id text CHECK (char_length(dodo_payment_id) BETWEEN 1 AND 255),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, source_kind, source_key),
  CHECK (remaining <= amount),
  CHECK (expires_at > starts_at),
  CHECK (reversed_at IS NULL OR remaining = 0)
);
CREATE INDEX credit_grants_unspent ON app.credit_grants (tenant_id, expires_at) WHERE remaining > 0;
CREATE INDEX credit_grants_payment ON app.credit_grants (tenant_id, dodo_payment_id)
  WHERE dodo_payment_id IS NOT NULL;

-- One hold per action. The rate, margin, minimum, deadline length and settings version are the approved ones.
CREATE TABLE app.credit_holds (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  action_key text NOT NULL CHECK (char_length(action_key) BETWEEN 1 AND 255),
  steps jsonb NOT NULL CHECK (jsonb_typeof(steps) = 'array' AND jsonb_array_length(steps) > 0),
  settings_version bigint NOT NULL CHECK (settings_version >= 0),
  provider_cost_micros_per_credit bigint NOT NULL CHECK (provider_cost_micros_per_credit > 0),
  minimum_charge_credits bigint NOT NULL CHECK (minimum_charge_credits > 0),
  estimate_margin_percent bigint NOT NULL CHECK (estimate_margin_percent >= 0),
  unknown_cost_hold_hours bigint NOT NULL CHECK (unknown_cost_hold_hours > 0),
  estimate bigint NOT NULL CHECK (estimate > 0),
  amount bigint NOT NULL CHECK (amount >= estimate),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'unknown', 'settled', 'released')),
  deadline timestamptz NOT NULL,
  charge bigint CHECK (charge BETWEEN 0 AND amount),
  excess bigint NOT NULL DEFAULT 0 CHECK (excess >= 0),
  created_at timestamptz NOT NULL,
  closed_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, action_key),
  CHECK ((status IN ('settled', 'released')) = (charge IS NOT NULL AND closed_at IS NOT NULL)),
  CHECK (status <> 'released' OR charge = 0),
  CHECK (excess = 0 OR charge = amount)
);
CREATE INDEX credit_holds_due ON app.credit_holds (tenant_id, deadline) WHERE status IN ('open', 'unknown');

-- The ledger. `amount` is the entry's effect on its grant, so a grant's entries always add up to `remaining`.
CREATE TABLE app.credit_entries (
  id uuid NOT NULL DEFAULT uuidv7(),
  tenant_id uuid NOT NULL REFERENCES app.billing_accounts (tenant_id),
  grant_id uuid NOT NULL,
  hold_id uuid,
  kind text NOT NULL
    CHECK (kind IN ('grant', 'hold', 'release', 'charge', 'expiry', 'reversal', 'correction')),
  amount bigint NOT NULL CHECK (amount <> 0),
  correction_key text CHECK (char_length(correction_key) BETWEEN 1 AND 255),
  reason text CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  operator text CHECK (char_length(btrim(operator)) BETWEEN 1 AND 255),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, correction_key, grant_id),
  FOREIGN KEY (tenant_id, grant_id) REFERENCES app.credit_grants (tenant_id, id),
  FOREIGN KEY (tenant_id, hold_id) REFERENCES app.credit_holds (tenant_id, id),
  CHECK ((kind IN ('hold', 'release', 'charge')) = (hold_id IS NOT NULL)),
  CHECK (CASE
    WHEN kind IN ('grant', 'release') THEN amount > 0
    WHEN kind = 'correction' THEN true
    ELSE amount < 0
  END),
  CHECK (num_nonnulls(correction_key, reason, operator) = CASE WHEN kind = 'correction' THEN 3 ELSE 0 END)
);
CREATE INDEX credit_entries_hold ON app.credit_entries (tenant_id, hold_id) WHERE hold_id IS NOT NULL;

ALTER TABLE app.billing_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.billing_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.billing_accounts
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.credit_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.credit_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.credit_grants
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.credit_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.credit_holds FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON app.credit_holds
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE app.credit_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.credit_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY ledger_read ON app.credit_entries FOR SELECT
  USING (tenant_id = app.current_tenant_id());
CREATE POLICY ledger_append ON app.credit_entries FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id());

REVOKE ALL ON TABLE app.billing_accounts, app.credit_grants, app.credit_holds, app.credit_entries FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    REVOKE ALL ON TABLE app.billing_accounts, app.credit_grants, app.credit_holds, app.credit_entries
      FROM slides_app;
    GRANT SELECT, INSERT, UPDATE (dodo_customer_id, notice_address, last_read_started_at)
      ON TABLE app.billing_accounts TO slides_app;
    GRANT SELECT, INSERT, UPDATE (remaining, frozen_at, reversed_at) ON TABLE app.credit_grants TO slides_app;
    GRANT SELECT, INSERT, UPDATE (steps, status, deadline, charge, excess, closed_at)
      ON TABLE app.credit_holds TO slides_app;
    GRANT SELECT, INSERT ON TABLE app.credit_entries TO slides_app;
  END IF;
END $$;

COMMIT;
