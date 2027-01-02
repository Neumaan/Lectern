/** Extracts a short, log-safe error code or name without leaking messages or stack traces. */
export function errorSummary(error: unknown): string {
  if (error instanceof Error) {
    if ("code" in error && typeof error.code === "string") return error.code;
    return error.name;
  }
  return "UNKNOWN_ERROR";
}
