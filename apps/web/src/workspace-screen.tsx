import {
  APP_ROUTES,
  defaultFeatures,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  publicSiteHref,
  SIGN_OUT_PATH,
  type PublicFeatures,
  type PublicLocalization,
  type PublicNavigation,
  type UiLabels,
} from "@acme/config";
import { Button, UiKitProvider } from "@acme/ui";
import { useQueries } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { boundedRead, useFallbackReport } from "./bounded-read.ts";
import { workspaceClient } from "./workspace-client.ts";

declare const __PUBLIC_SITE_ORIGIN__: string;

const homeHref = publicSiteHref(__PUBLIC_SITE_ORIGIN__, window.location.origin, APP_ROUTES.home);
const helpHref = publicSiteHref(__PUBLIC_SITE_ORIGIN__, window.location.origin, APP_ROUTES.help);

const navLinkClass = "rounded-sm text-link hover:text-link-hover hover:underline";

const AccountCommands = lazy(() => import("./account-commands.tsx"));

type AccountLink = { href: string; label: string };

/** Opens the command palette of the account pages, from its button or with Control+K or Command+K. */
function CommandButton({ links, label }: { links: AccountLink[]; label: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function showCommands(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", showCommands);
    return () => window.removeEventListener("keydown", showCommands);
  }, []);
  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="outline"
      >
        {label}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <AccountCommands links={links} label={label} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}

/** The account pages, and the form that ends the session on this device. */
function AccountNavigation({
  navigation,
  searchCommands,
}: {
  navigation: PublicNavigation;
  searchCommands: string;
}) {
  const links: AccountLink[] = [
    { href: APP_ROUTES.preferences, label: navigation.preferencesLabel },
    { href: APP_ROUTES.profile, label: navigation.profileLabel },
    { href: APP_ROUTES.security, label: navigation.securityLabel },
    { href: APP_ROUTES.billing, label: navigation.billingLabel },
  ];
  return (
    <nav
      aria-label={navigation.accountNavLabel}
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium"
    >
      {links.map(({ href, label }) => (
        <a className={navLinkClass} href={href} key={href}>
          {label}
        </a>
      ))}
      <CommandButton label={searchCommands} links={links} />
      <form action={SIGN_OUT_PATH} method="post">
        <Button size="sm" type="submit" variant="outline">
          {navigation.signOutLabel}
        </Button>
      </form>
    </nav>
  );
}

function WorkspaceHeader({
  appName,
  navigation,
  features,
  searchCommands,
  signedOut,
}: {
  appName: string;
  navigation: PublicNavigation;
  features: PublicFeatures;
  searchCommands: string;
  signedOut: boolean;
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
              <a className={navLinkClass} href={homeHref}>
                {navigation.publicSiteLabel}
              </a>
            )}
            {features.helpPage && (
              <a className={navLinkClass} href={helpHref}>
                {navigation.helpLabel}
              </a>
            )}
          </nav>
        )}
        {!signedOut && <AccountNavigation navigation={navigation} searchCommands={searchCommands} />}
      </div>
    </header>
  );
}

/** Each published read of the shell, named as its fallback report names it. */
function shellQueries() {
  const { workspace } = workspaceClient.client;
  const keys = workspaceClient.orpc.workspace;
  const staleTime = 5_000;
  return [
    {
      ...boundedRead(
        keys.bootstrap.queryKey(),
        (signal) => workspace.bootstrap(undefined, { signal }),
        "app name",
      ),
      staleTime,
    },
    {
      ...boundedRead(keys.content.queryKey(), (signal) => workspace.content(undefined, { signal }), "content"),
      staleTime,
    },
    {
      ...boundedRead(keys.features.queryKey(), (signal) => workspace.features(undefined, { signal }), "features"),
      staleTime,
    },
    {
      ...boundedRead(
        keys.localization.queryKey(),
        (signal) => workspace.localization(undefined, { signal }),
        "localization",
      ),
      staleTime,
    },
  ] as const;
}

/**
 * The published shell every workspace and sign-in page shows: app name, navigation, features, localization and
 * content, read from the API's workspace content source. Each value is the default until its read answers. Every
 * read gives up at the deployment's shell deadline, and each fallback is reported.
 */
export function useRuntimeShell() {
  const [settings, content, features, localization] = useQueries(
    { queries: shellQueries() },
    workspaceClient.queryClient,
  );
  useFallbackReport("app name", settings.error);
  useFallbackReport("localization", localization.error);
  useFallbackReport("content", content.error);
  useFallbackReport("features", features.error);
  const published = content.data ?? defaultPublicContent;
  const screen = {
    appName: settings.data?.appName ?? defaultProductSettings.appName,
    navigation: published.navigation,
    features: features.data ?? defaultFeatures,
    localization: localization.data ?? defaultLocalization,
    titleTemplate: published.copy.titleTemplate,
    uiLabels: published.uiLabels,
  };
  return { pending: content.isPending || features.isPending, content: published, settings, screen };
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

type WorkspaceScreenProps = {
  /** Lets a page of cards use the full width instead of the reading width. */
  wide?: boolean;
  heading: string;
  appName?: string;
  navigation?: PublicNavigation;
  features?: PublicFeatures;
  localization?: PublicLocalization;
  /** The published `copy.titleTemplate`. Every caller passes it, so a published template reaches every page. */
  titleTemplate: string;
  /** The published `uiLabels`. Every caller passes them, so every UI kit component on the page shows them. */
  uiLabels: UiLabels;
  /** Set on the public sign-in pages, whose header has no account to link to. */
  signedOut?: boolean;
  children: ReactNode;
};

export function WorkspaceScreen({
  wide = false,
  heading,
  appName = defaultProductSettings.appName,
  navigation = defaultPublicContent.navigation,
  features = defaultFeatures,
  localization = defaultLocalization,
  titleTemplate,
  uiLabels,
  signedOut = false,
  children,
}: WorkspaceScreenProps) {
  useDocumentShell(formatCopy(titleTemplate, { heading, appName }), localization);

  return (
    <UiKitProvider labels={uiLabels} localization={localization}>
      <a
        className="sr-only rounded-md bg-surface-elevated px-4 py-2 text-foreground focus:not-sr-only focus:absolute focus:top-2 focus:start-2"
        href="#workspace-content"
      >
        {navigation.skipToContentLabel}
      </a>
      <WorkspaceHeader
        appName={appName}
        features={features}
        navigation={navigation}
        searchCommands={uiLabels.searchCommands}
        signedOut={signedOut}
      />
      <main className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-20" id="workspace-content" tabIndex={-1}>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">{heading}</h1>
        <div className={`mt-4 leading-relaxed text-muted-foreground ${wide ? "" : "max-w-prose"}`}>{children}</div>
      </main>
    </UiKitProvider>
  );
}
