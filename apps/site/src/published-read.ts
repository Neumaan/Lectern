import { httpOriginSchema, ignoreUnknownFields } from "@acme/config";
import { safeFetch, type SafeFetchJsonOptions, type SingleAttemptBudget } from "@acme/http";

export type PublishedReadOptions = {
  /** What keeps the build's values when a read fails, named at the start of each report. */
  reader: string;
  /** The API origin setting, named in the report when it is missing or invalid. */
  origin: { name: string; value: string | undefined };
  /** The caller shows the build's values already, so a slow or failed read gets no second attempt. */
  budget: SingleAttemptBudget;
  /** Reports each read that fell back to the build's values (D-037). */
  report: (error: Error) => void;
};

/**
 * Reads one published value from the API. A missing origin or a failed read reports why and returns `undefined`,
 * so the caller keeps the build's value and the fallback is never silent.
 */
export function createPublishedRead({ reader, origin, budget, report }: PublishedReadOptions) {
  const apiOrigin = httpOriginSchema.safeParse(origin.value);
  return async function read<T>(path: string, schema: SafeFetchJsonOptions<T>["schema"]): Promise<T | undefined> {
    if (!apiOrigin.success) {
      report(new Error(`${reader} uses the build's ${path}: ${origin.name} is missing or invalid.`));
      return undefined;
    }
    // The API can be deployed before this build, so a setting it added must not hide the rest.
    const result = await safeFetch(new URL(path, apiOrigin.data).href, {
      schema: ignoreUnknownFields(schema),
      ...budget,
    });
    if (result.isOk()) return result.value;
    report(new Error(`${reader} uses the build's ${path}: the read failed with ${result.error.code}.`));
    return undefined;
  };
}
