import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { stagingDeclaration } from "@acme/config";

/** Server secrets that the staging declaration does not sync yet, and the operator's provider credentials. */
const undeclaredServerSecrets = [
  "UPSTASH_REDIS_REST_TOKEN",
  "INFISICAL_CLIENT_SECRET",
  "RENDER_API_KEY",
  "CLOUDFLARE_API_TOKEN",
];

/** Every secret a server target receives and neither browser target does, plus the undeclared ones. */
export function serverOnlyNames() {
  const { secrets } = stagingDeclaration;
  const browser = new Set([...secrets.site, ...secrets.workspace]);
  const server = [...secrets.api, ...secrets.migration, ...secrets.objects].filter((name) => !browser.has(name));
  return [...new Set([...server, ...undeclaredServerSecrets])].toSorted();
}

/**
 * The names no file the workspace host serves to a browser may hold. The workspace Worker reads its own secrets by
 * name, so its bundle holds those names, but the static build beside it must not.
 */
export function browserForbiddenNames() {
  return [...new Set([...serverOnlyNames(), ...stagingDeclaration.secrets.workspace])].toSorted();
}

/**
 * Values shaped like a server credential. A Clerk publishable key (`pk_test_`, `pk_live_`) and a plain origin
 * match none of them, so they are the only Clerk and address values a bundle may carry.
 */
const secretShapes: Readonly<Record<string, RegExp>> = {
  "billing-economics": /(?:providerCostMicrosPerCredit|estimateMarginPercent)["']?\s*:\s*\d/u,
  "clerk-secret-key": /\bsk_(?:test|live)_[A-Za-z0-9]{16,}/u,
  "brevo-api-key": /\bxkeysib-[A-Za-z0-9-]{16,}/u,
  "webhook-signing-secret": /\bwhsec_[A-Za-z0-9+/=]{16,}/u,
  "pem-key": /-----BEGIN [A-Z ]*KEY-----/u,
  "database-url": /\bpostgres(?:ql)?:\/\/[^\s/:@"'`]+:[^\s/@"'`]+@/u,
  jwt: /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/u,
  "sentry-dsn": /\bhttps?:\/\/[a-f0-9]{32}@/u,
};

/** Files a build emits that hold no code or text: fonts, images, and source maps, which are never served. */
const skipped = new Set([".png", ".jpg", ".webp", ".ico", ".woff", ".woff2", ".map"]);

function rulesFor(text: string, names: readonly string[]) {
  const named = names.filter((name) => new RegExp(`\\b${name}\\b`, "u").test(text)).map((name) => `name:${name}`);
  const shaped = Object.entries(secretShapes)
    .filter(([, shape]) => shape.test(text))
    .map(([rule]) => `value:${rule}`);
  return [...named, ...shaped];
}

/** Reads every text file under `roots` and reports each server-only name or secret shape it holds. */
export function scanBundles(roots: readonly string[], base: string, names = serverOnlyNames()) {
  const scanned: string[] = [];
  // Each finding names the file and the rule, never the value it matched.
  const findings: { file: string; rule: string }[] = [];
  for (const root of roots) {
    const files = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !skipped.has(extname(entry.name)))
      .map((entry) => join(entry.parentPath, entry.name))
      .toSorted();
    for (const path of files) {
      const file = relative(base, path).replaceAll("\\", "/");
      scanned.push(file);
      for (const rule of rulesFor(readFileSync(path, "utf8"), names)) findings.push({ file, rule });
    }
  }
  return { scanned, findings };
}
