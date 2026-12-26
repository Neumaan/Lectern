import {
  APP_ROUTES,
  defaultFeatures,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  publicSiteHref,
  type PublicFeatures,
  type PublicLocalization,
  type PublicNavigation,
} from "@acme/config";
import { queryOptions, useQueries, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { workspaceClient } from "./workspace-client.ts";

declare const __PUBLIC_SITE_ORIGIN__: string;

const homeHref = publicSiteHref(__PUBLIC_SITE_ORIGIN__, window.location.origin, APP_ROUTES.home);
const helpHref = publicSiteHref(__PUBLIC_SITE_ORIGIN__, window.location.origin, APP_ROUTES.help);

function WorkspaceHeader({
  appName,
  navigation,
  features,
}: {
  appName: string;
  navigation: PublicNavigation;
  features: PublicFeatures;
}) {
  return (
    <header className="border-b border-border bg-surface text-surface-foreground">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <a className="rounded-sm text-xl font-semibold tracking-tight text-foreground" href={APP_ROUTES.workspace}>
          {appName}
        </a>
        {(features.publicSiteLink || features.helpPage) && (
          <nav aria-label={appName} className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
            {features.publicSiteLink && (
              <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={homeHref}>
                {navigation.publicSiteLabel}
              </a>
            )}
            {features.helpPage && (
              <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={helpHref}>
                {navigation.helpLabel}
              </a>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}

class ShellDeadlineError extends Error {
  override readonly name = "ShellDeadlineError";
}

/** Rejects a read that has not answered within `deadlineMs`, and cancels it. Without a deadline it waits. */
async function withinDeadline<T>(
  read: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  deadlineMs: number | undefined,
  what: string,
) {
  if (deadlineMs === undefined) return read(signal);
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new ShellDeadlineError(`the published ${what} did not arrive within ${deadlineMs} ms`);
      controller.abort(error);
      reject(error);
    }, deadlineMs);
  });
  try {
    return await Promise.race([read(controller.signal), late]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

function boundedRead<T>(
  queryKey: QueryKey,
  read: (signal: AbortSignal) => Promise<T>,
  { deadlineMs }: ShellOptions,
  what: string,
) {
  return queryOptions({ queryKey, queryFn: ({ signal }) => withinDeadline(read, signal, deadlineMs, what) });
}

function fallbackReason(error: unknown) {
  return error instanceof ShellDeadlineError ? error.message : `the published value is unavailable`;
}

/** Reports each read that fell back to its default, so a missed deadline or failed read is never silent. */
function useFallbackReport(onFallback: ShellOptions["onFallback"], what: string, error: unknown) {
  useEffect(() => {
    if (onFallback !== undefined && error !== null && error !== undefined) {
      onFallback(`The page uses the default ${what}: ${fallbackReason(error)}.`);
    }
  }, [onFallback, what, error]);
}

type ShellOptions = {
  /** How long the content and features reads may take before the defaults apply. */
  deadlineMs?: number;
  onFallback?: (message: string) => void;
};

/**
 * The published shell every workspace and sign-in page shows: app name, navigation, features, localization and
 * content, read from the API's workspace content source. Each value is the default until its read answers.
 */
export function useRuntimeShell(options: ShellOptions = {}) {
  const { client, orpc, queryClient } = workspaceClient;
  const [settings, content, features, localization] = useQueries(
    {
      queries: [
        orpc.workspace.bootstrap.queryOptions(),
        boundedRead(
          orpc.workspace.content.queryKey(),
          (signal) => client.workspace.content(undefined, { signal }),
          options,
          "content",
        ),
        boundedRead(
          orpc.workspace.features.queryKey(),
          (signal) => client.workspace.features(undefined, { signal }),
          options,
          "features",
        ),
        orpc.workspace.localization.queryOptions(),
      ],
    },
    queryClient,
  );
  useFallbackReport(options.onFallback, "content", content.error);
  useFallbackReport(options.onFallback, "features", features.error);
  const published = content.data ?? defaultPublicContent;
  const screen = {
    appName: settings.data?.appName ?? defaultProductSettings.appName,
    navigation: published.navigation,
    features: features.data ?? defaultFeatures,
    localization: localization.data ?? defaultLocalization,
    titleTemplate: published.copy.titleTemplate,
  };
  return { pending: content.isPending || features.isPending, content: published, screen };
}

/** Keeps the document title, language and direction on the published values. */
function useDocumentShell(title: string, { locale, direction }: PublicLocalization) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = direction;
  }, [locale, direction]);
}

export function WorkspaceScreen({
  heading,
  appName = defaultProductSettings.appName,
  navigation = defaultPublicContent.navigation,
  features = defaultFeatures,
  localization = defaultLocalization,
  titleTemplate,
  children,
}: {
  heading: string;
  appName?: string;
  navigation?: PublicNavigation;
  features?: PublicFeatures;
  localization?: PublicLocalization;
  /** The published `copy.titleTemplate`. Every caller passes it, so a published template reaches every page. */
  titleTemplate: string;
  children: ReactNode;
}) {
  useDocumentShell(formatCopy(titleTemplate, { heading, appName }), localization);

  return (
    <>
      <a
        className="sr-only rounded-md bg-surface-elevated px-4 py-2 text-foreground focus:not-sr-only focus:absolute focus:top-2 focus:start-2"
        href="#workspace-content"
      >
        {navigation.skipToContentLabel}
      </a>
      <WorkspaceHeader appName={appName} features={features} navigation={navigation} />
      <main className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-20" id="workspace-content" tabIndex={-1}>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">{heading}</h1>
        <div className="mt-4 max-w-prose leading-relaxed text-muted-foreground">{children}</div>
      </main>
    </>
  );
}
