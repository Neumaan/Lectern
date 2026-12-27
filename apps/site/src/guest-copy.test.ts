import type { IncomingMessage, ServerResponse } from "node:http";
import {
  defaultLimits,
  defaultProductSettings,
  defaultPublicContent,
  limitsFor,
  projectPublicLocalization,
  publicContentPath,
  publicLocalizationPath,
} from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { createGuestCopyReader } from "./guest-copy.ts";

const server = createLocalHttpServerHarness();
const built = {
  unavailablePage: { lang: "en-US", dir: "ltr", heading: "Built heading" },
  notFoundMessage: "Built not-found message",
} as const;
const http = limitsFor("http", defaultLimits);
const published = {
  content: {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      guestUnavailableHeading: "Shared decks rest here",
      notFoundSiteMessage: "Nothing at this address",
    },
  },
  localization: projectPublicLocalization({
    ...defaultProductSettings,
    localization: { ...defaultProductSettings.localization, locale: "ar", direction: "rtl" },
  }),
};

async function startApi(respond: (path: string | undefined, res: ServerResponse) => void) {
  const seen: string[] = [];
  const origin = await server.start((req: IncomingMessage, res: ServerResponse) => {
    seen.push(req.url ?? "");
    respond(req.url, res);
  });
  return { origin, seen };
}

function sorted(paths: readonly string[]) {
  return paths.toSorted((a, b) => a.localeCompare(b));
}

function json(res: ServerResponse, body: unknown) {
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
}

afterEach(async () => {
  await server.close();
});

test("renders the published heading, language and not-found message", async () => {
  const api = await startApi((path, res) =>
    json(res, path === publicLocalizationPath ? published.localization : published.content),
  );
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built });

  expect(await copy.unavailablePage()).toEqual({ lang: "ar", dir: "rtl", heading: "Shared decks rest here" });
  expect(await copy.notFoundMessage()).toBe("Nothing at this address");
  expect(sorted(api.seen)).toEqual(sorted([publicContentPath, publicContentPath, publicLocalizationPath]));
});

test("a failed read keeps the build's values after exactly one attempt", async () => {
  const api = await startApi((_path, res) => res.writeHead(503).end());
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built });

  expect(await copy.unavailablePage()).toEqual(built.unavailablePage);
  expect(sorted(api.seen)).toEqual(sorted([publicContentPath, publicLocalizationPath]));
  expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
  expect(api.seen).toHaveLength(3);
});

test("a response outside the public copy schema keeps the build's values", async () => {
  const api = await startApi((_path, res) => json(res, { copy: { guestUnavailableHeading: "<script>" } }));
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built });

  expect(await copy.unavailablePage()).toEqual(built.unavailablePage);
  expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
});

test("a read that outlasts the deployment's deadline keeps the build's values", async () => {
  // The fake API never answers, so only the deadline ends each read.
  const api = await startApi(() => undefined);
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http: { ...http, deadlineMs: 200 }, built });

  expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
  expect(api.seen).toEqual([publicContentPath]);
});

test("a missing or invalid API origin keeps the build's values without a read", async () => {
  for (const apiOrigin of [undefined, "", "not an origin"]) {
    const copy = createGuestCopyReader({ apiOrigin, http, built });
    expect(await copy.unavailablePage()).toEqual(built.unavailablePage);
    expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
  }
});
