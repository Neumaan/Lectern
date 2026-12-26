import { z } from "zod";
import stagingDefaults from "../defaults/staging.json" with { type: "json" };

const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const segments = (name: string) => name.split(/[^a-z0-9]+/u);
const productionSegment = (name: string) =>
  segments(name).some((part) => part === "prod" || part === "production");
const envName = z.string().regex(/^[A-Z][A-Z0-9_]*$/u);
const surfaceSchema = z.object({ name: z.string().regex(dnsLabel), main: z.string().min(1) }).strict();

const declarationSchema = z
  .object({
    environment: z.literal("staging"),
    hostLabels: z.object({ site: z.string(), share: z.string(), workspace: z.string(), api: z.string() }).strict(),
    workers: z.object({ site: surfaceSchema, workspace: surfaceSchema }).strict(),
    render: z
      .object({
        service: z.string().regex(dnsLabel),
        region: z.literal("virginia"),
        plan: z.string().min(1),
        branch: z.string().min(1),
        healthCheckPath: z.string().startsWith("/"),
        apiBaseUrl: z.url({ protocol: /^https$/u }),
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
    infisical: z
      .object({ environment: z.string(), secretPath: z.string().startsWith("/"), apiBaseUrl: z.url() })
      .strict(),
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
    providerDeadlineMs: z.number().int().min(100).max(60_000),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: string) =>
      context.addIssue({ code: "custom", path: path.split("."), message: "invalid" });
    const named: Record<string, string> = {
      "hostLabels.site": value.hostLabels.site,
      "hostLabels.share": value.hostLabels.share,
      "hostLabels.workspace": value.hostLabels.workspace,
      "hostLabels.api": value.hostLabels.api,
      "workers.site.name": value.workers.site.name,
      "workers.workspace.name": value.workers.workspace.name,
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
    if (value.workers.site.name === value.workers.workspace.name) issue("workers");
    if (value.r2.buckets.settings === value.r2.buckets.tenantObjects) issue("r2.buckets");
    // The API runtime gets neither the migration role nor the tenant-object bucket.
    if (value.secrets.api.some((name) => /^(?:MIGRATION_|TENANT_OBJECTS_)/u.test(name))) issue("secrets.api");
  });

export type StagingDeclaration = z.infer<typeof declarationSchema>;

function fieldList(error: z.ZodError) {
  return [...new Set(error.issues.map((issue) => issue.path.join(".")))].join(", ");
}

export function parseStagingDeclaration(raw: unknown): StagingDeclaration {
  const result = declarationSchema.safeParse(raw);
  if (!result.success) throw new Error(`Invalid staging declaration. Fields: ${fieldList(result.error)}`);
  return result.data;
}

export const stagingDeclaration: StagingDeclaration = parseStagingDeclaration(stagingDefaults);
