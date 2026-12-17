import { expect, test } from "vitest";
import { createApi } from "./index.ts";

test("serves process liveness without external services", async () => {
  const api = createApi();
  try {
    const response = await api.inject({ method: "GET", url: "/healthz" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json\b/u);
    expect(response.payload).toBe('{"status":"ok"}');
  } finally {
    await api.close();
  }
});
