import { expect, test } from "vitest";
import { createMigratedPgliteDatabase } from "./runtime-config-harness.ts";

test("creates a migrated PGlite database that passes readiness and closes cleanly", async () => {
  const db = await createMigratedPgliteDatabase();
  try {
    expect(await db.checkReadiness()).toEqual({ status: "ready" });
  } finally {
    await db.close();
  }
}, 30_000);
