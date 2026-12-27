/**
 * Cloudflare's static-assets binding with `html_handling: "none"` and `not_found_handling: "none"`: it serves a file
 * only at its exact path and answers anything else with an empty 404. It records each path it was asked for.
 */
export function createAssetsBinding(files: Readonly<Record<string, string>>) {
  const requested: string[] = [];
  return {
    requested,
    fetch(request: Request) {
      const { pathname } = new URL(request.url);
      requested.push(pathname);
      const file = files[pathname];
      if (file === undefined) return Promise.resolve(new Response(null, { status: 404 }));
      const body = request.method === "HEAD" ? null : file;
      return Promise.resolve(
        new Response(body, { headers: { "cache-control": "public, max-age=0, must-revalidate" } }),
      );
    },
  };
}
