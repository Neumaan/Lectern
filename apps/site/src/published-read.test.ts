import { publicContentPath, publicContentSchema, defaultPublicContent } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { createPublishedRead } from "./published-read.ts";

const server = createLocalHttpServerHarness();
const budget = { deadlineMs: 2_000, maxAttempts: 1 } as const;

function readerFor(value: string | undefined) {
  const reports: string[] = [];
  const read = createPublishedRead({
    reader: "The test page",
    origin: { name: "TEST_ORIGIN", value },
    budget,
    report: (error) => reports.push(error.message),
  });
  return { read, reports };
}

afterEach(async () => {
  await server.close();
});

test("returns the published value and reports nothing", async () => {
  const origin = await server.start((_req, res) =>
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(defaultPublicContent)),
  );
  const { read, reports } = readerFor(origin);

  expect(await read(publicContentPath, publicContentSchema)).toEqual(defaultPublicContent);
  expect(reports).toEqual([]);
});

test("reports a failed read by its reader, path and error code after one attempt", async () => {
  const seen: string[] = [];
  const origin = await server.start((req, res) => {
    seen.push(req.url ?? "");
    res.writeHead(503).end();
  });
  const { read, reports } = readerFor(origin);

  expect(await read(publicContentPath, publicContentSchema)).toBeUndefined();
  expect(seen).toEqual([publicContentPath]);
  expect(reports).toEqual([
    `The test page uses the build's ${publicContentPath}: the read failed with UPSTREAM_ERROR.`,
  ]);
});

test("reports a missing or invalid origin by its setting name", async () => {
  for (const value of [undefined, "", "https://api.example.test/path"]) {
    const { read, reports } = readerFor(value);
    expect(await read(publicContentPath, publicContentSchema)).toBeUndefined();
    expect(reports).toEqual([
      `The test page uses the build's ${publicContentPath}: TEST_ORIGIN is missing or invalid.`,
    ]);
  }
});
