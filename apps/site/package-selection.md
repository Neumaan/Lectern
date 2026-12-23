# Public site package selection

Registry metadata checked on 2026-12-17. Both packages are MIT-licensed and maintained on npm by Fred K. Schott and Matthew Phillips. Neither direct package declares a `preinstall`, `install` or `postinstall` script or an OS/CPU restriction.

| Package                                                                       | Purpose                                                | Stable release | Runtime and peers                                                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------- |
| [Astro 7.5.2](https://www.npmjs.com/package/astro/v/7.5.2)                    | Static HTML build and local HTTP preview               | 2026-12-15     | Node ≥22.23.4, pnpm ≥7.1.0, optional `@astrojs/markdown-remark ^7.3.0`                              |
| [Starlight 0.43.3](https://www.npmjs.com/package/@astrojs/starlight/v/0.43.3) | Documentation content and accessible Astro page layout | 2026-12-11     | Peer Astro `^7.2.10` and optional `@astrojs/markdown-remark ^7.3.0`. Astro supplies the Node floor. |

The Windows x64 frozen install, build and HTTP tests used Node 26.15.1 and pnpm 12.29.0. Linux verification belongs with the integrated workspace. The Windows install succeeded with dependency lifecycle scripts disabled.

## Workspace integration

Add a workspace override for `'@astrojs/starlight>@astrojs/mdx': 8.1.6` before regenerating the central lockfile. Starlight 0.43.3 requests MDX `^8.0.3` and supplies `@astrojs/markdown-satteri ^0.4.3`. MDX 8.2.0 requires `@astrojs/markdown-satteri ^0.5.0`. MDX 8.1.6 was the latest release with a compatible peer range. It requires Astro `^7.2.10` and Node ≥22.23.4, uses the same maintainers and MIT license, and declares no install lifecycle scripts. The scoped override passed `pnpm peers check`. [MDX 8.1.6](https://www.npmjs.com/package/@astrojs/mdx/v/8.1.6)

Provide `PUBLIC_WORKSPACE_URL` to the site build and dev commands when the workspace runs on a separate origin. Use the full URL ending in `/app` from the root stack configuration. The site uses `/app` for same-origin hosting. Astro accepts the host and port from CLI flags. Starlight skips sitemap generation until a canonical site URL is configured.

The temporary production dependency audit reported three moderate `css-what` findings through Starlight and Astro's build dependencies. All three name 8.1.0 as the first patched release. The integrated lockfile needs separate audit verification. [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942), [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff).

## Verification

- The home and help HTTP tests each returned 404 before their route existed. The not-found test returned the default search instructions before the site's recovery copy was added.
- `pnpm --filter @slides/site build` generated the home, help and error pages. The HTTP tests requested that static output through Astro preview and checked route content, workspace links, missing routes and assets, and favicon delivery.
- A Windows Chromium run against the built output passed direct loads, reloads, Tab and Enter navigation, visible focus and no horizontal overflow for both routes at 360×800, 768×1024 and 1440×900. Preview rejected a second listener on an occupied port.
