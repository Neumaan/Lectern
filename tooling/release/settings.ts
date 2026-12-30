import { z } from "zod";

/** The surface-probe settings that the release gate, the smoke and the rollback operator all read. */
export const surfaceProbeSettings = {
  /** A two-segment guest content path, which every release must refuse. */
  RELEASE_GUEST_PATH: z.string().regex(/^\/[a-z0-9_-]+\/[a-z0-9_-]+$/u),
  RELEASE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000),
};

/** A guest link that no artifact owns, so probing it never touches customer content. */
export const unavailableGuestPath = "/unavailable-artifact/unavailable-content";
