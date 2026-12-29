import { z } from "zod";

/** The longest idempotency key a configuration command accepts. A `CHECK` constraint in the database repeats it. */
const IDEMPOTENCY_KEY_MAX_LENGTH = 128;
/** The longest reason an audited staff change accepts. The `CHECK` constraints in the database repeat it. */
export const AUDIT_REASON_MAX_LENGTH = 500;

export const configIdempotencyKeySchema = z.string().trim().min(1).max(IDEMPOTENCY_KEY_MAX_LENGTH);
export const auditReasonSchema = z.string().trim().min(1).max(AUDIT_REASON_MAX_LENGTH);
