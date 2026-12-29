import { z } from "zod";
import { tenantIdSchema } from "@acme/ids";
import stagingDefaults from "../defaults/staging.json" with { type: "json" };
import { decodeClerkPublishableKey } from "./clerk-key.ts";
import type { EnvRecord } from "./deployment-settings.ts";
import { zodFieldList } from "./field-list.ts";
import {
  databaseLimits,
  migrationLockLimits,
  stagingApiConstants,
  type StagingApiDerivedVariable,
} from "./staging-api-variables.ts";
import { APP_ROUTES } from "./routes.ts";
import type { localOrigins } from "./site.ts";
import { formatTrustProxy, trustProxySchema } from "./trust-proxy.ts";

const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
export const stagingBaseDomainSchema = z.string().refine((domain) => {
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) => dnsLabel.test(label)) && /[a-z]/u.test(labels.at(-1) ?? "");
});
const segments = (name: string) => name.split(/[^a-z0-9]+/u);
const productionSegment = (name: string) =>
  segments(name).some((part) => part === "prod" || part === "production");
const envName = z.string().regex(/^[A-Z][A-Z0-9_]*$/u);
const workerSchema = z
  .object({
    name: z.string().regex(dnsLabel),
    main: z.string().min(1),
    assets: z.string().min(1),
    notFoundHandling: z.enum(["404-page", "single-page-application", "none"]),
  })
  .strict();
// A Cron-only Worker: no assets and no routes.
const cronWorkerSchema = z
  .object({ name: z.string().regex(dnsLabel), main: z.string().min(1), crons: z.array(z.string().min(1)).min(1) })
  .strict();

const declarationSchema = z
  .object({
    environment: z.literal("staging"),
    hostLabels: z.object({ site: z.string(), guest: z.string(), workspace: z.string(), api: z.string() }).strict(),
    workers: z
      .object({
        compatibilityDate: z.iso.date(),
        site: workerSchema,
        workspace: workerSchema,
        keepAwake: cronWorkerSchema,
      })
      .strict(),
    render: z
      .object({
        service: z.string().regex(dnsLabel),
        region: z.literal("virginia"),
        plan: z.string().min(1),
        branch: z.string().min(1),
        healthCheckPath: z.string().startsWith("/"),
        buildCommand: z.string().min(1),
        startCommand: z.string().min(1),
      })
      .strict(),
    neon: z.object({ hostSuffix: z.string().startsWith("."), poolerSuffix: z.string().min(1) }).strict(),
    r2: z
      .object({
        endpointSuffix: z.string().startsWith("."),
        buckets: z.object({ settings: z.string(), tenantObjects: z.string() }).strict(),
      })
      .strict(),
    clerk: z
      .object({ issuerSuffix: z.string().startsWith("."), publishableKeyPrefix: z.literal("pk_test_") })
      .strict(),
    infisical: z.object({ environment: z.string(), secretPath: z.string().startsWith("/") }).strict(),
    secrets: z
      .object({
        api: z.array(envName),
        migration: z.array(envName),
        objects: z.array(envName),
        site: z.array(envName),
        workspace: z.array(envName),
      })
      .strict(),
    rotationDays: z.number().int().min(1).max(365),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: string) =>
      context.addIssue({ code: "custom", path: path.split("."), message: "invalid" });
    const named: Record<string, string> = {
      ...Object.fromEntries(Object.entries(value.hostLabels).map(([k, v]) => [`hostLabels.${k}`, v])),
      "workers.site.name": value.workers.site.name,
      "workers.workspace.name": value.workers.workspace.name,
      "workers.keepAwake.name": value.workers.keepAwake.name,
      "render.service": value.render.service,
      "r2.buckets.settings": value.r2.buckets.settings,
      "r2.buckets.tenantObjects": value.r2.buckets.tenantObjects,
      "infisical.environment": value.infisical.environment,
    };
    for (const [path, name] of Object.entries(named)) {
      if (!dnsLabel.test(name) || !segments(name).includes(value.environment) || productionSegment(name))
        issue(path);
    }
    if (new Set(Object.values(value.hostLabels)).size !== 4) issue("hostLabels");
    const { site, workspace, keepAwake } = value.workers;
    if (new Set([site.name, workspace.name, keepAwake.name]).size !== 3) issue("workers");
    if (value.r2.buckets.settings === value.r2.buckets.tenantObjects) issue("r2.buckets");
    // The API runtime gets neither the migration role nor the tenant-object bucket.
    if (value.secrets.api.some((name) => /^(?:MIGRATION_|TENANT_OBJECTS_)/u.test(name))) issue("secrets.api");
  });

export type StagingDeclaration = z.infer<typeof declarationSchema>;

export function parseStagingDeclaration(raw: unknown): StagingDeclaration {
  const result = declarationSchema.safeParse(raw);
  if (!result.success) throw new Error(`Invalid staging declaration. Fields: ${zodFieldList(result.error)}`);
  return result.data;
}

export const stagingDeclaration: StagingDeclaration = parseStagingDeclaration(stagingDefaults);
export const stagingRehearsalLimits = { vus: 2, requests: 32, seconds: 45, timeoutMs: 3_000 } as const;

function inputSchema(declaration: StagingDeclaration) {
  const { neon, clerk } = declaration;
  return z
    .object({
      STAGING_BASE_DOMAIN: stagingBaseDomainSchema,
      CLOUDFLARE_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/u),
      NEON_STAGING_HOST: z
        .string()
        .refine(
          (host) =>
            host.endsWith(neon.hostSuffix) && /^ep-[a-z0-9-]+$/u.test(host.slice(0, -neon.hostSuffix.length)),
        )
        .refine((host) => !host.slice(0, -neon.hostSuffix.length).endsWith(neon.poolerSuffix)),
      NEON_STAGING_DATABASE: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/u),
      CLERK_STAGING_ISSUER: z
        .url({ protocol: /^https$/u })
        .transform((value) => new URL(value))
        .refine((url) => url.pathname === "/" && url.hostname.endsWith(clerk.issuerSuffix))
        .transform((url) => url.origin),
      CLERK_STAGING_PUBLISHABLE_KEY: z.string(),
      STAGING_OPERATIONS_TENANT_ID: tenantIdSchema.optional(),
      STAGING_API_TRUST_PROXY: trustProxySchema,
    })
    .superRefine((value, context) => {
      const key = value.CLERK_STAGING_PUBLISHABLE_KEY;
      const decoded = decodeClerkPublishableKey(key);
      if (
        !key.startsWith(clerk.publishableKeyPrefix) ||
        decoded === undefined ||
        `https://${decoded.frontendApi}` !== value.CLERK_STAGING_ISSUER
      ) {
        context.addIssue({ code: "custom", path: ["CLERK_STAGING_PUBLISHABLE_KEY"], message: "invalid" });
      }
    });
}

type StagingInputs = z.infer<ReturnType<typeof inputSchema>>;

function parseInputs(env: EnvRecord, declaration: StagingDeclaration): StagingInputs {
  const schema = inputSchema(declaration);
  const result = schema.safeParse(Object.fromEntries(Object.keys(schema.shape).map((name) => [name, env[name]])));
  if (!result.success) throw new Error(`Invalid staging inventory. Fields: ${zodFieldList(result.error)}`);
  return result.data;
}

function sharedVariables(declaration: StagingDeclaration, input: StagingInputs) {
  const endpoint = `https://${input.CLOUDFLARE_ACCOUNT_ID}${declaration.r2.endpointSuffix}`;
  const directHost = input.NEON_STAGING_HOST;
  const endpointId = directHost.slice(0, -declaration.neon.hostSuffix.length);
  const pooledHost = `${endpointId}${declaration.neon.poolerSuffix}${declaration.neon.hostSuffix}`;
  return {
    endpoint,
    directTarget: `${directHost}/${input.NEON_STAGING_DATABASE}`,
    environment: { APP_ENVIRONMENT: declaration.environment },
    settingsBucket: {
      PUBLIC_SETTINGS_R2_ENDPOINT: endpoint,
      PUBLIC_SETTINGS_R2_BUCKET: declaration.r2.buckets.settings,
    },
    database: { ...databaseLimits(), APP_DATABASE_TARGET: `${pooledHost}/${input.NEON_STAGING_DATABASE}` },
  };
}

type Shared = ReturnType<typeof sharedVariables>;

function serverVariables(declaration: StagingDeclaration, input: StagingInputs, origins: Origins, shared: Shared) {
  const { environment, database, settingsBucket } = shared;
  const derived: Record<Exclude<StagingApiDerivedVariable, "OPERATIONS_TENANT_ID">, string> = {
    APP_DATABASE_TARGET: database.APP_DATABASE_TARGET,
    WORKSPACE_ORIGIN: origins.workspace,
    PUBLIC_SITE_ORIGIN: origins.site,
    CLERK_ISSUER: input.CLERK_STAGING_ISSUER,
    PUBLIC_SETTINGS_R2_ENDPOINT: settingsBucket.PUBLIC_SETTINGS_R2_ENDPOINT,
    API_TRUST_PROXY: formatTrustProxy(input.STAGING_API_TRUST_PROXY),
  };
  const tenant = input.STAGING_OPERATIONS_TENANT_ID;
  const operations = tenant === undefined ? {} : { OPERATIONS_TENANT_ID: tenant };
  return {
    api: { ...stagingApiConstants(declaration), ...derived, ...operations },
    migration: {
      ...environment,
      ...database,
      ...migrationLockLimits(),
      MIGRATION_DATABASE_TARGET: shared.directTarget,
      ...operations,
    },
    objects: {
      ...environment,
      ...settingsBucket,
      TENANT_OBJECTS_R2_ENDPOINT: shared.endpoint,
      TENANT_OBJECTS_R2_BUCKET: declaration.r2.buckets.tenantObjects,
    },
  };
}

function browserVariables(input: StagingInputs, origins: Origins, shared: Shared) {
  return {
    site: {
      ...shared.environment,
      PUBLIC_SITE_ORIGIN: origins.site,
      PUBLIC_SHARE_ORIGIN: origins.guest,
      PUBLIC_WORKSPACE_URL: `${origins.workspace}${APP_ROUTES.workspace}`,
      PUBLIC_API_ORIGIN: origins.api,
    },
    workspace: {
      ...shared.environment,
      VITE_PUBLIC_SITE_ORIGIN: origins.site,
      VITE_API_ORIGIN: origins.api,
      VITE_CLERK_PUBLISHABLE_KEY: input.CLERK_STAGING_PUBLISHABLE_KEY,
    },
  };
}

function deriveTargets(declaration: StagingDeclaration, input: StagingInputs, origins: Origins) {
  const shared = sharedVariables(declaration, input);
  const env = {
    ...serverVariables(declaration, input, origins, shared),
    ...browserVariables(input, origins, shared),
  };
  const target = (name: TargetName): StagingTarget => ({ env: env[name], secrets: declaration.secrets[name] });
  const targets: Record<TargetName, StagingTarget> = {
    api: target("api"),
    migration: target("migration"),
    objects: target("objects"),
    site: target("site"),
    workspace: target("workspace"),
  };
  return { endpoint: shared.endpoint, targets };
}

// The same keys as `localOrigins`. `guest` is the host that serves share links to Guests.
type Surface = Exclude<keyof typeof localOrigins, "workspaceUrl">;
type Origins = Record<Surface, string>;
export type TargetName = "api" | "migration" | "objects" | "site" | "workspace";
export type StagingTarget = {
  readonly env: Readonly<Record<string, string>>;
  readonly secrets: readonly string[];
};

export function stagingAddresses(domain: string, declaration = stagingDeclaration) {
  const host = (surface: Surface) => `${declaration.hostLabels[surface]}.${domain}`;
  const hosts = { site: host("site"), guest: host("guest"), workspace: host("workspace"), api: host("api") };
  const origins = {
    site: `https://${hosts.site}`,
    guest: `https://${hosts.guest}`,
    workspace: `https://${hosts.workspace}`,
    api: `https://${hosts.api}`,
  };
  return { hosts, origins };
}

export function parseStagingInventory(env: EnvRecord, declarationInput: unknown = stagingDeclaration) {
  const declaration = parseStagingDeclaration(declarationInput);
  const input = parseInputs(env, declaration);
  const { hosts, origins } = stagingAddresses(input.STAGING_BASE_DOMAIN, declaration);
  const { endpoint, targets } = deriveTargets(declaration, input, origins);
  const { workers } = declaration;
  return {
    environment: declaration.environment,
    hosts,
    origins,
    workers: {
      site: {
        ...workers.site,
        routes: [hosts.site, hosts.guest],
        vars: { PUBLIC_HOST: hosts.site, SHARE_HOST: hosts.guest, API_ORIGIN: origins.api },
      },
      workspace: { ...workers.workspace, routes: [hosts.workspace], vars: { API_ORIGIN: origins.api } },
      keepAwake: { ...workers.keepAwake, routes: [], vars: { KEEP_AWAKE_TARGET_ORIGIN: origins.api } },
    },
    render: { ...declaration.render, customDomain: hosts.api },
    buckets: {
      settings: { name: declaration.r2.buckets.settings, endpoint },
      tenantObjects: { name: declaration.r2.buckets.tenantObjects, endpoint },
    },
    infisical: declaration.infisical,
    targets,
  };
}

export type StagingInventory = ReturnType<typeof parseStagingInventory>;
