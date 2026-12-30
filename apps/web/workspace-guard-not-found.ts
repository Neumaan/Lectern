import {
  APP_ROUTES,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  ignoreUnknownFields,
  publicBrandingPath,
  publicBrandingSchema,
  publicContentPath,
  publicContentSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
} from "@acme/config";
import { safeFetch, type HttpError } from "@acme/http";

type NotFoundDeps = {
  apiOrigin: string;
  checkDeadlineMs: number;
  warn(message: string): void;
};

const htmlEntities: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(text: string) {
  return text.replace(/[&<>"]/gu, (character) => htmlEntities[character] ?? character);
}

function fallback<T>(deps: NotFoundDeps, what: string, error: HttpError, value: T) {
  deps.warn(
    `Workspace not-found page uses the default ${what}: the published ${what} is unavailable (${error.code}).`,
  );
  return value;
}

export async function renderNotFoundResponse(deps: NotFoundDeps, request: Request): Promise<Response> {
  const budget = { maxAttempts: 1, deadlineMs: deps.checkDeadlineMs } as const;
  const [content, localization, branding] = await Promise.all([
    safeFetch(`${deps.apiOrigin}${publicContentPath}`, {
      ...budget,
      schema: ignoreUnknownFields(publicContentSchema),
    }),
    safeFetch(`${deps.apiOrigin}${publicLocalizationPath}`, {
      ...budget,
      schema: ignoreUnknownFields(publicLocalizationSchema),
    }),
    safeFetch(`${deps.apiOrigin}${publicBrandingPath}`, {
      ...budget,
      schema: ignoreUnknownFields(publicBrandingSchema),
    }),
  ]);
  const { copy } = content.isOk() ? content.value : fallback(deps, "content", content.error, defaultPublicContent);
  const { locale, direction } = localization.isOk()
    ? localization.value
    : fallback(deps, "localization", localization.error, defaultLocalization);
  const { appName } = branding.isOk()
    ? branding.value
    : fallback(deps, "branding", branding.error, { appName: defaultProductSettings.appName });
  const title = formatCopy(copy.titleTemplate, { heading: copy.notFoundHeading, appName });
  const body =
    request.method === "HEAD"
      ? null
      : `<!doctype html><html lang="${escapeHtml(locale)}" dir="${direction}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><main><h1>${escapeHtml(copy.notFoundHeading)}</h1><a href="${APP_ROUTES.workspace}">${escapeHtml(copy.backToWorkspaceLabel)}</a></main></html>`;
  return new Response(body, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}
