import { expect, test } from "vitest";
import { httpOriginSchema, portSchema } from "../../index.ts";

test("validates ports and HTTP origins", () => {
  expect(portSchema.parse("8080")).toBe(8080);
  expect(httpOriginSchema.parse("https://lectern.example/")).toBe("https://lectern.example");
});
