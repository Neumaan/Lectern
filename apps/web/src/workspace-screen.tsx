import { useEffect } from "react";
import type { ReactNode } from "react";

declare const __PUBLIC_SITE_ORIGIN__: string;

const siteOrigin = __PUBLIC_SITE_ORIGIN__ === window.location.origin ? "" : __PUBLIC_SITE_ORIGIN__;

export function WorkspaceScreen({ heading, children }: { heading: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${heading} | Slides`;
  }, [heading]);

  return (
    <>
      <a
        className="sr-only rounded-md bg-white px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        href="#workspace-content"
      >
        Skip to content
      </a>
      <header className="border-b border-workspace-border bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <a className="rounded-sm text-xl font-semibold tracking-tight" href="/app">
            Slides
          </a>
          <nav aria-label="Slides" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
            <a className="rounded-sm hover:underline" href={`${siteOrigin}/`}>
              Public site
            </a>
            <a className="rounded-sm hover:underline" href={`${siteOrigin}/help`}>
              Help
            </a>
          </nav>
        </div>
      </header>
      <main
        className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-20"
        id="workspace-content"
        tabIndex={-1}
      >
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{heading}</h1>
        <div className="mt-4 max-w-prose leading-relaxed text-workspace-muted">{children}</div>
      </main>
    </>
  );
}
