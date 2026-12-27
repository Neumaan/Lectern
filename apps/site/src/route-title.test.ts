import { defaultPublicContent } from "@acme/config";
import { expect, test } from "vitest";
import { applyTitleTemplate } from "./route-title.ts";

function route(heading: string) {
  return {
    entry: { data: { title: heading } },
    head: [
      { tag: "meta" as const, attrs: { charset: "utf-8" } },
      { tag: "title" as const, content: `${heading} | Starlight` },
    ],
  };
}

test("titles the page with the copy's template instead of Starlight's delimiter", () => {
  const page = route("Help");
  applyTitleTemplate(page, { titleTemplate: "{appName}: {heading}", appName: "Studio" });
  expect(page.head).toEqual([
    { tag: "meta", attrs: { charset: "utf-8" } },
    { tag: "title", content: "Studio: Help" },
  ]);
});

test("the default template keeps the page then the product name", () => {
  const page = route("Home");
  applyTitleTemplate(page, { titleTemplate: defaultPublicContent.copy.titleTemplate, appName: "Lectern" });
  expect(page.head[1]).toEqual({ tag: "title", content: "Home | Lectern" });
});
