import {
  publicBrandingPath,
  publicBrandingSchema,
  publicContentPath,
  publicContentSchema,
  publicFeaturesPath,
  publicFeaturesSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
} from "@acme/config";
import type { SafeFetchJsonOptions, SingleAttemptBudget } from "@acme/http";
import { createPublishedRead } from "../published-read.ts";

export type RuntimeSettingsOptions = {
  /** The build's `PUBLIC_API_ORIGIN`. */
  apiOrigin: string | undefined;
  /** The page already shows the build's values, so each read gets one attempt within the build's deadline. */
  budget: SingleAttemptBudget;
  /** Reports each read that fell back to the build's values. The page passes the browser's `reportError` (D-037). */
  report: (error: Error) => void;
};

/** Reads the published settings the public site applies after load. A value is `undefined` where its read failed. */
export async function readRuntimeSettings({ apiOrigin, budget, report }: RuntimeSettingsOptions) {
  const read = createPublishedRead({
    reader: "The page",
    origin: { name: "PUBLIC_API_ORIGIN", value: apiOrigin },
    budget,
    report,
  });
  // These responses are validated once per page. Compiling the parsers here costs more than reusing them would save.
  const readOnce = <T>(path: string, schema: SafeFetchJsonOptions<T>["schema"]) =>
    read(path, { safeParse: (value) => schema.safeParse(value, { jitless: true }) });
  const [branding, content, features, localization] = await Promise.all([
    readOnce(publicBrandingPath, publicBrandingSchema),
    readOnce(publicContentPath, publicContentSchema),
    readOnce(publicFeaturesPath, publicFeaturesSchema),
    readOnce(publicLocalizationPath, publicLocalizationSchema),
  ]);
  return { branding, content, features, localization };
}
