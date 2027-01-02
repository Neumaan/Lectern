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

/** Records what the reader reports, the way the Worker hands it to workerd's `reportError`. */
function recorder() {
  const reports: string[] = [];
  return { reports, report: (error: Error) => reports.push(error.message) };
}

function sorted(paths: readonly string[]) {
  return paths.toSorted((a, b) => a.localeCompare(b));
}

/** What one unavailable page and one not-found message report when each of their reads falls back for `reason`. */
function fallbackReports(reason: string) {
  return sorted([publicContentPath, publicLocalizationPath, publicContentPath]).map(
    (path) => `The guest response uses the build's ${path}: ${reason}.`,
  );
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
  const { reports, report } = recorder();
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built, report });

  expect(await copy.unavailablePage()).toEqual({ lang: "ar", dir: "rtl", heading: "Shared decks rest here" });
  expect(await copy.notFoundMessage()).toBe("Nothing at this address");
  expect(sorted(api.seen)).toEqual(sorted([publicContentPath, publicContentPath, publicLocalizationPath]));
  expect(reports).toEqual([]);
});

test("renders the published copy when a newer API sends a label this Worker does not know", async () => {
  const uiLabels = { ...published.content.uiLabels, dockPanel: "Dock panel" };
  const api = await startApi((path, res) =>
    json(res, path === publicLocalizationPath ? published.localization : { ...published.content, uiLabels }),
  );
  const { reports, report } = recorder();
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built, report });

  expect(await copy.notFoundMessage()).toBe("Nothing at this address");
  expect((await copy.unavailablePage()).heading).toBe("Shared decks rest here");
  expect(reports).toEqual([]);
});

test("a failed read keeps the build's values after exactly one attempt and reports it", async () => {
  const api = await startApi((_path, res) => res.writeHead(503).end());
  const { reports, report } = recorder();
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built, report });

  expect(await copy.unavailablePage()).toEqual(built.unavailablePage);
  expect(sorted(api.seen)).toEqual(sorted([publicContentPath, publicLocalizationPath]));
  expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
  expect(api.seen).toHaveLength(3);
  expect(sorted(reports)).toEqual(fallbackReports("the read failed with UPSTREAM_ERROR"));
});

test("a response outside the public copy schema keeps the build's values and reports it", async () => {
  const api = await startApi((_path, res) => json(res, { copy: { guestUnavailableHeading: "<script>" } }));
  const { reports, report } = recorder();
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http, built, report });

  expect([await copy.unavailablePage(), await copy.notFoundMessage()]).toEqual([
    built.unavailablePage,
    built.notFoundMessage,
  ]);
  expect(sorted(reports)).toEqual(fallbackReports("the read failed with INVALID_RESPONSE"));
});

test("a read that outlasts the deployment's deadline keeps the build's values and reports it", async () => {
  // The fake API never answers, so only the deadline ends each read.
  const api = await startApi(() => undefined);
  const { reports, report } = recorder();
  const copy = createGuestCopyReader({ apiOrigin: api.origin, http: { ...http, deadlineMs: 200 }, built, report });

  expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
  expect(api.seen).toEqual([publicContentPath]);
  expect(reports).toEqual([
    `The guest response uses the build's ${publicContentPath}: the read failed with TIMEOUT.`,
  ]);
});

test("a missing or invalid API origin keeps the build's values without a read and reports it", async () => {
  for (const apiOrigin of [undefined, "", "not an origin"]) {
    const { reports, report } = recorder();
    const copy = createGuestCopyReader({ apiOrigin, http, built, report });
    expect(await copy.unavailablePage()).toEqual(built.unavailablePage);
    expect(await copy.notFoundMessage()).toBe(built.notFoundMessage);
    expect(sorted(reports)).toEqual(fallbackReports("the API_ORIGIN binding is missing or invalid"));
  }
});
