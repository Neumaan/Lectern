import { defaultProductSettings } from "@acme/config";
import { useEffect } from "react";
import type { ReactNode } from "react";

declare const __PUBLIC_SITE_ORIGIN__: string;

const siteOrigin = __PUBLIC_SITE_ORIGIN__ === window.location.origin ? "" : __PUBLIC_SITE_ORIGIN__;

function WorkspaceHeader({ appName }: { appName: string }) {
  return (
    <header className="border-b border-border bg-surface text-surface-foreground">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <a className="rounded-sm text-xl font-semibold tracking-tight text-foreground" href="/app">
          {appName}
        </a>
        <nav aria-label={appName} className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
          <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={`${siteOrigin}/`}>
            Public site
          </a>
          <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={`${siteOrigin}/help`}>
            Help
          </a>
        </nav>
      </div>
    </header>
  );
}

export function WorkspaceScreen({
  heading,
  appName = defaultProductSettings.appName,
  children,
}: {
  heading: string;
  appName?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${heading} | ${appName}`;
  }, [heading, appName]);

  return (
    <>
      <a
        className="sr-only rounded-md bg-surface-elevated px-4 py-2 text-foreground focus:not-sr-only focus:absolute focus:top-2 focus:start-2"
        href="#workspace-content"
      >
        Skip to content
      </a>
      <WorkspaceHeader appName={appName} />
      <main className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-20" id="workspace-content" tabIndex={-1}>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">{heading}</h1>
        <div className="mt-4 max-w-prose leading-relaxed text-muted-foreground">{children}</div>
      </main>
    </>
  );
}
