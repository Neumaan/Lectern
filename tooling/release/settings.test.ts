import { expect, test } from "vitest";
import { z } from "zod";
import { surfaceProbeSettings } from "./settings.ts";

const schema = z.object(surfaceProbeSettings);

test("accepts a two-segment guest path and a bounded probe deadline", () => {
  const env = { RELEASE_GUEST_PATH: "/unavailable-artifact/content", RELEASE_REQUEST_TIMEOUT_MS: "2000" };
  expect(schema.parse(env)).toEqual({ ...env, RELEASE_REQUEST_TIMEOUT_MS: 2_000 });
  for (const path of ["/one", "/one/two/three", "one/two", "/one/../two", "/one/two?x=1"]) {
    expect(schema.safeParse({ ...env, RELEASE_GUEST_PATH: path }).success).toBe(false);
  }
  for (const timeout of ["99", "60001", "soon"]) {
    expect(schema.safeParse({ ...env, RELEASE_REQUEST_TIMEOUT_MS: timeout }).success).toBe(false);
  }
});
