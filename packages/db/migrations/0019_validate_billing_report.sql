SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

ALTER TABLE app.billing_mismatches VALIDATE CONSTRAINT billing_mismatches_resolved_reason_len;
ALTER TABLE app.billing_mismatches VALIDATE CONSTRAINT billing_mismatches_resolved_by_len;
ALTER TABLE app.billing_mismatches VALIDATE CONSTRAINT billing_mismatches_resolution_consistent;
ALTER TABLE app.billing_mismatches VALIDATE CONSTRAINT billing_mismatches_resolved_after_found;

COMMIT;
