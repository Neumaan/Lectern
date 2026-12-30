import type { z } from "zod";

type Reader<T> = Pick<z.ZodType<T>, "safeParse">;
type UnknownField = { owner: readonly PropertyKey[]; key: string; value: unknown };

const isContainer = (value: unknown): value is Record<PropertyKey, unknown> =>
  typeof value === "object" && value !== null;

function containerAt(root: unknown, path: readonly PropertyKey[]) {
  let current = root;
  for (const key of path) current = isContainer(current) ? current[key] : undefined;
  return isContainer(current) ? current : undefined;
}

/** Parses with a strict schema again without the fields it did not know, and returns those fields. */
function readKnownFields<T>(schema: Reader<T>, ...[value, params]: Parameters<Reader<T>["safeParse"]>) {
  const strict = schema.safeParse(value, params);
  const unknown: UnknownField[] = [];
  if (strict.success) return { result: strict, unknown };
  const known = structuredClone(value);
  for (const issue of strict.error.issues) {
    if (issue.code !== "unrecognized_keys") continue;
    const owner = containerAt(known, issue.path);
    if (owner === undefined) continue;
    for (const key of issue.keys) {
      unknown.push({ owner: issue.path, key, value: owner[key] });
      Reflect.deleteProperty(owner, key);
    }
  }
  return { result: unknown.length === 0 ? strict : schema.safeParse(known, params), unknown };
}

/**
 * Reads a response from an API that may be newer than this build. It drops the fields the strict schema does not
 * know and still validates every other one. Use it only to read: what the API stores is checked strictly.
 */
export function ignoreUnknownFields<T>(schema: Reader<T>): Reader<T> {
  return { safeParse: (value, params) => readKnownFields(schema, value, params).result };
}

/** Like `ignoreUnknownFields`, but puts the unknown fields back, for settings that are edited and published again. */
export function keepUnknownFields<T>(schema: Reader<T>): Reader<T> {
  return {
    safeParse(value, params) {
      const { result, unknown } = readKnownFields(schema, value, params);
      if (!result.success) return result;
      for (const field of unknown) {
        const owner = containerAt(result.data, field.owner);
        if (owner !== undefined) owner[field.key] = field.value;
      }
      return result;
    },
  };
}

/** Where a value has fields the schema does not know, such as `uiLabels.dockPanel`. A list position reads as `*`. */
export function unknownFieldPaths<T>(schema: Reader<T>, value: unknown): string[] {
  return readKnownFields(schema, value, { jitless: true }).unknown.map(({ owner, key }) =>
    [...owner, key].map((part) => (typeof part === "number" ? "*" : String(part))).join("."),
  );
}
