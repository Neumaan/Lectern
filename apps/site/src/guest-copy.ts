import {
  httpOriginSchema,
  publicContentPath,
  publicContentSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  type PublicLocalization,
} from "@acme/config";
import { safeFetch, type HttpBudget, type SafeFetchJsonOptions } from "@acme/http";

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
};

/** Reads the published copy and localization for the guest responses, once per response. */
export function createGuestCopyReader({ apiOrigin, http, built }: GuestCopyOptions) {
  const origin = httpOriginSchema.safeParse(apiOrigin);
  // A visitor waits for the response, so a slow or failed read falls back to the build's values at once.
  const budget = { deadlineMs: http.deadlineMs, maxAttempts: 1 } as const;
  async function read<T>(path: string, schema: SafeFetchJsonOptions<T>["schema"]): Promise<T | undefined> {
    if (!origin.success) return undefined;
    const result = await safeFetch(new URL(path, origin.data).href, { schema, ...budget });
    return result.isOk() ? result.value : undefined;
  }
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
