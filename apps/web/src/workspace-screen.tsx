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
import { useEffect } from "react";
import type { ReactNode } from "react";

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
  titleTemplate = defaultPublicContent.copy.titleTemplate,
  children,
}: {
  heading: string;
  appName?: string;
  navigation?: PublicNavigation;
  features?: PublicFeatures;
  localization?: PublicLocalization;
  titleTemplate?: string;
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
