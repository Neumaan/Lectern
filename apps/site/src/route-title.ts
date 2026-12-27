import { formatCopy } from "@acme/config";
import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { builtSettings } from "./built-settings.ts";

type PageTitle = { titleTemplate: string; appName: string };
/** The parts of Starlight's route data the title reads and writes. */
type TitledRoute = {
  entry: { data: { title: string } };
  head: { tag: string; content?: string | undefined }[];
};

/** Replaces Starlight's `<page> | <site>` title with the copy's title template. */
export function applyTitleTemplate(route: TitledRoute, title: PageTitle) {
  const element = route.head.find(({ tag }) => tag === "title");
  if (element === undefined) return;
  element.content = formatCopy(title.titleTemplate, { heading: route.entry.data.title, appName: title.appName });
}

export const onRequest = defineRouteMiddleware(({ locals }) => {
  applyTitleTemplate(locals.starlightRoute, {
    titleTemplate: builtSettings.content.copy.titleTemplate,
    appName: builtSettings.branding.appName,
  });
});
