import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("LegalDocumentView shows version, effective date, and unpublished notice from LEGAL_PAGE_COPY", () => {
  const source = readFileSync(new URL("./LegalDocumentView.astro", import.meta.url), "utf8");
  expect(source).toContain("resolveLegalVersion");
  expect(source).toContain("LEGAL_PAGE_COPY.effectiveDateLabel");
  expect(source).toContain("LEGAL_PAGE_COPY.unpublishedNotice");
});
