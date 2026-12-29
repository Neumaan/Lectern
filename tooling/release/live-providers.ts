import { setTimeout as pause } from "node:timers/promises";
import { releaseIdentitySchema, stagingDeclaration } from "@acme/config";
import { safeFetch, type CallBudget } from "@acme/http";
import { z } from "zod";
import type { DeployTarget } from "./rollback.ts";

/** Only the reads retry within `budget`. A provider write gets one attempt, because it may have taken effect. */
type BaseOptions = { origin: string; token: string; budget: CallBudget };
type Activation = { target: DeployTarget; release: string; signal: AbortSignal };
type Request = { path: string; signal: AbortSignal; json?: unknown };

function providerCall(options: BaseOptions) {
  return async <T>(request: Request, schema: z.ZodType<T>): Promise<T> => {
    request.signal.throwIfAborted();
    const result = await safeFetch(`${options.origin}${request.path}`, {
      method: request.json === undefined ? "GET" : "POST",
      json: request.json,
      headers: { authorization: `Bearer ${options.token}` },
      signal: request.signal,
      schema,
      ...options.budget,
    });
    if (result.isErr()) throw new Error(`Release provider call failed (${result.error.code}).`);
    return result.value;
  };
}

const cloudflareEnvelope = <T>(result: z.ZodType<T>) => z.object({ success: z.literal(true), result });
const versionList = cloudflareEnvelope(
  z.array(
    z.object({
      id: z.uuid(),
      annotations: z.object({ "workers/tag": z.string().optional() }).optional(),
    }),
  ),
);
const trafficAllocation = z.object({ version_id: z.uuid(), percentage: z.number() });
const cloudflareDeployments = cloudflareEnvelope(
  z.object({
    deployments: z.array(
      z.object({
        id: z.uuid(),
        versions: z.array(trafficAllocation),
      }),
    ),
  }),
);
const cloudflareCreated = cloudflareEnvelope(z.object({ id: z.uuid() }));

export function createCloudflareRelease(options: BaseOptions & { accountId: string }) {
  const call = providerCall(options);
  const account = `/accounts/${options.accountId}/workers`;
  async function serving(target: "site" | "workspace", release: string, signal: AbortSignal) {
    const name = stagingDeclaration.workers[target].name;
    const versions = await call({ path: `${account}/workers/${name}/versions?per_page=100`, signal }, versionList);
    const retained = versions.result.filter((version) => version.annotations?.["workers/tag"] === release);
    if (retained.length !== 1 || retained[0] === undefined)
      throw new Error("No retained Worker version uniquely matches the release.");
    const path = `${account}/scripts/${name}/deployments`;
    const deployments = await call({ path, signal }, cloudflareDeployments);
    const active = deployments.result.deployments[0];
    const version = retained[0].id;
    const current =
      active?.versions.length === 1 &&
      active.versions[0]?.percentage === 100 &&
      active.versions[0].version_id === version
        ? active.id
        : undefined;
    return { version, current, path };
  }
  return {
    async activeId(target: "site" | "workspace", release: string, signal: AbortSignal) {
      const { current } = await serving(target, release, signal);
      if (current === undefined) throw new Error("Expected one active Worker version for the release.");
      return current;
    },
    async activate({ target, release, signal }: Activation) {
      if (target === "api") throw new Error("Cannot activate the API through Cloudflare.");
      const { version, current, path } = await serving(target, release, signal);
      if (current !== undefined) return;
      await call(
        { path, signal, json: { strategy: "percentage", versions: [{ version_id: version, percentage: 100 }] } },
        cloudflareCreated,
      );
    },
  };
}

const renderDeploy = z.object({
  id: z.string().regex(/^dep-[a-z0-9]+$/u),
  commit: z.object({ id: releaseIdentitySchema }),
  status: z.string(),
});
const service = z
  .object({
    name: z.literal(stagingDeclaration.render.service),
    branch: z.literal(stagingDeclaration.render.branch),
    autoDeploy: z.literal("no").optional(),
    autoDeployTrigger: z.literal("off").optional(),
  })
  .refine((record) => record.autoDeploy !== undefined || record.autoDeployTrigger !== undefined);
const renderDeployList = z.array(z.object({ deploy: renderDeploy }));
const pending = new Set([
  "created",
  "queued",
  "build_in_progress",
  "pre_deploy_in_progress",
  "update_in_progress",
]);

type RenderPolling = {
  call: ReturnType<typeof providerCall>;
  base: string;
  wait: (signal: AbortSignal) => Promise<void>;
};

async function awaitRenderLive(
  { call, base, wait }: RenderPolling,
  record: z.infer<typeof renderDeploy>,
  release: string,
  signal: AbortSignal,
) {
  let deployment = record;
  while (pending.has(deployment.status)) {
    if (deployment.commit.id !== release || deployment.id !== record.id)
      throw new Error("Render deploy named a different release.");
    await wait(signal);
    deployment = await call({ path: `${base}/deploys/${record.id}`, signal }, renderDeploy);
  }
  if (deployment.status !== "live" || deployment.commit.id !== release || deployment.id !== record.id) {
    throw new Error("Render did not make the requested release live.");
  }
  return deployment.id;
}

export function createRenderRelease(
  options: BaseOptions & { serviceId: string; wait?: (signal: AbortSignal) => Promise<void> },
) {
  const call = providerCall(options);
  const base = `/services/${options.serviceId}`;
  const wait = options.wait ?? ((signal: AbortSignal) => pause(1_000, undefined, { signal }));
  const list = (signal: AbortSignal) => call({ path: `${base}/deploys?limit=100`, signal }, renderDeployList);
  const polling = { call, base, wait };
  return {
    async activeId(release: string, signal: AbortSignal) {
      const active = (await list(signal)).find(({ deploy }) => deploy.status === "live")?.deploy;
      if (active?.commit.id !== release) throw new Error("Render is serving a different release.");
      return active.id;
    },
    async deploy(release: string, signal: AbortSignal) {
      await call({ path: base, signal }, service);
      const deployment = await call(
        { path: `${base}/deploys`, signal, json: { commitId: release } },
        renderDeploy,
      );
      return awaitRenderLive(polling, deployment, release, signal);
    },
    async activate({ target, release, signal }: Activation) {
      if (target !== "api") throw new Error("Only the API can be activated through Render.");
      await call({ path: base, signal }, service);
      const versions = (await list(signal)).map(({ deploy }) => deploy);
      if (versions.some((deploy) => deploy.status === "live" && deploy.commit.id === release)) return;
      const retained = versions.find((deploy) => deploy.status === "deactivated" && deploy.commit.id === release);
      if (retained === undefined) throw new Error("No retained Render deploy matches the release.");
      const deployment = await call(
        { path: `${base}/rollback`, signal, json: { deployId: retained.id } },
        renderDeploy,
      );
      await awaitRenderLive(polling, deployment, release, signal);
    },
  };
}
