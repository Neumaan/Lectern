import { expect, test } from "vitest";
import * as email from "../index.ts";

test("offers one factory whose interface is queueing and delivering", async () => {
  expect(Object.keys(email)).toEqual(["createEmail"]);
  const { setupEmail } = await import("./lib/email-fixture.ts");
  const fixture = await setupEmail();
  expect(Object.keys(fixture.email)).toEqual(["queue", "deliver"]);
}, 30_000);
