import {
  publicContentPath,
  publicContentSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  type PublicLocalization,
} from "@acme/config";
import type { HttpBudget } from "@acme/http";
import { createPublishedRead } from "./published-read.ts";

/** What the guest unavailable page renders: the copy's heading in the localization's language. */
export type GuestUnavailablePage = {
  lang: PublicLocalization["locale"];
  dir: PublicLocalization["direction"];
  heading: string;
};

export type GuestCopyOptions = {
  /** The Worker's API origin binding. A missing or invalid origin keeps the build's values. */
  apiOrigin: string | undefined;
  /** The deployment's HTTP budget. Each read gets its deadline and one attempt. */
  http: HttpBudget;
  /** The build's values, shown when a read fails or runs out of time (D-038). */
  built: { unavailablePage: GuestUnavailablePage; notFoundMessage: string };
  /** Reports each read that fell back to the build's values (D-037). The Worker passes workerd's `reportError`. */
  report: (error: Error) => void;
};

/** Reads the published copy and localization for the guest responses, once per response. */
export function createGuestCopyReader({ apiOrigin, http, built, report }: GuestCopyOptions) {
  const read = createPublishedRead({
    reader: "The guest response",
    origin: { name: "the API_ORIGIN binding", value: apiOrigin },
    // A visitor waits for the response, so a slow or failed read falls back to the build's values at once.
    budget: { deadlineMs: http.deadlineMs, maxAttempts: 1 },
    report,
  });
  return {
    async unavailablePage(): Promise<GuestUnavailablePage> {
      const [content, localization] = await Promise.all([
        read(publicContentPath, publicContentSchema),
        read(publicLocalizationPath, publicLocalizationSchema),
      ]);
      return {
        lang: localization?.locale ?? built.unavailablePage.lang,
        dir: localization?.direction ?? built.unavailablePage.dir,
        heading: content?.copy.guestUnavailableHeading ?? built.unavailablePage.heading,
      };
    },
    async notFoundMessage(): Promise<string> {
      const content = await read(publicContentPath, publicContentSchema);
      return content?.copy.notFoundSiteMessage ?? built.notFoundMessage;
    },
  };
}
