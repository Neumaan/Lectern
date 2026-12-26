import type { z } from "zod";

/** The failing fields of a parse, each once, as dotted paths. Never includes a value. */
export function zodFieldList(error: z.ZodError): string {
  return [...new Set(error.issues.map((issue) => issue.path.join(".")))].join(", ");
}
