import { randomBytes } from "node:crypto";
import { safeFetch } from "@acme/http";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import {
  allocateObjectKey,
  createR2ObjectStore,
  parseObjectBucketBindings,
  type ObjectBucketBinding,
  type ObjectKey,
} from "@acme/storage";
import { loadSettingsBucketEnv } from "../../apps/api/src/env.ts";

// Every exercise request has a fixed deadline and no retry, so a full run makes at most this many calls.
export const MAX_EXERCISE_REQUESTS = 15;
const deadlineMs = 5_000;
const lifetimeMs = 60_000;
// One attempt per request keeps the call count fixed, so the backoff values are never used.
const storeBudget = {
  deadlineMs,
  maxAttempts: 1,
  http: { deadlineMs, maxAttempts: 1, baseBackoffMs: 0, maxBackoffMs: 0 },
};

export type ExerciseInput = {
  tenant: ObjectBucketBinding;
  settings: ObjectBucketBinding;
  tenantId: TenantId;
  clock: () => number;
  idGenerator: () => string;
};

export type ExerciseReport = { passed: boolean; failedStep?: string; cleanedUp: boolean };

class StepFailure extends Error {}

async function expectStatus(url: string, expected: readonly number[]): Promise<void> {
  const result = await safeFetch(url, { raw: true, deadlineMs, maxAttempts: 1 });
  const status = result.isOk()
    ? result.value.status
    : result.error._tag === "UpstreamFailure"
      ? result.error.status
      : 0;
  if (!expected.includes(status ?? 0)) throw new StepFailure();
}

async function expectBytes(url: string, bytes: Uint8Array): Promise<void> {
  const result = await safeFetch(url, { raw: true, deadlineMs, maxAttempts: 1 });
  if (!result.isOk() || Buffer.compare(result.value.bytes, bytes) !== 0) throw new StepFailure();
}

type SyntheticKeys = { original: ObjectKey; replacement: ObjectKey };
type Store = ReturnType<typeof createR2ObjectStore>;
const first = new TextEncoder().encode("synthetic object 1");
const second = new TextEncoder().encode("synthetic object 2");

async function writeSigned(store: Store, key: ObjectKey, bytes: Uint8Array): Promise<void> {
  const url = (await store.signWrite(key, lifetimeMs)).url;
  const result = await safeFetch(url, {
    method: "PUT",
    body: new Uint8Array(bytes),
    raw: true,
    deadlineMs,
    maxAttempts: 1,
  });
  if (!result.isOk()) throw new StepFailure();
}

const signedRead = async (store: Store, key: ObjectKey) => (await store.signRead(key, lifetimeMs)).url;

function denialSteps(input: ExerciseInput, key: ObjectKey) {
  const crossed = createR2ObjectStore({
    ...storeBudget,
    binding: { ...input.tenant, credentials: input.settings.credentials },
    clock: input.clock,
  });
  const backdated = createR2ObjectStore({
    ...storeBudget,
    binding: input.tenant,
    clock: () => input.clock() - 2 * lifetimeMs,
  });
  return [
    [
      "unsigned-denied",
      () => expectStatus(`${input.tenant.endpoint}/${input.tenant.bucket}/${key}`, [400, 401, 403]),
    ],
    ["settings-credentials-denied", async () => expectStatus(await signedRead(crossed, key), [401, 403])],
    ["expired-denied", async () => expectStatus(await signedRead(backdated, key), [403])],
  ] as const;
}

function exerciseSteps(input: ExerciseInput, keys: SyntheticKeys) {
  const store = createR2ObjectStore({ ...storeBudget, binding: input.tenant, clock: input.clock });
  const replace = async () => {
    await writeSigned(store, keys.replacement, second);
    await store.delete(keys.original);
    await expectStatus(await signedRead(store, keys.original), [404]);
    await expectBytes(await signedRead(store, keys.replacement), second);
  };
  const remove = async () => {
    await store.delete(keys.replacement);
    if ((await store.head(keys.replacement)) !== undefined) throw new StepFailure();
  };
  return [
    ["write", () => writeSigned(store, keys.original, first)],
    ["readback", async () => expectBytes(await signedRead(store, keys.original), first)],
    ...denialSteps(input, keys.original),
    ["replacement", replace],
    ["deletion", remove],
  ] as const;
}

async function removeAll(
  binding: ObjectBucketBinding,
  clock: () => number,
  keys: SyntheticKeys,
): Promise<boolean> {
  const store = createR2ObjectStore({ ...storeBudget, binding, clock });
  let cleanedUp = true;
  for (const key of [keys.original, keys.replacement]) {
    const deleted = await store
      .delete(key)
      .then(() => true)
      .catch(() => false);
    const absent = await store
      .head(key)
      .then((found) => found === undefined)
      .catch(() => false);
    cleanedUp = cleanedUp && deleted && absent;
  }
  return cleanedUp;
}

export async function runPrivateObjectExercise(input: ExerciseInput): Promise<ExerciseReport> {
  const keys: SyntheticKeys = {
    original: allocateObjectKey(input.tenantId, "private-original", input.idGenerator),
    replacement: allocateObjectKey(input.tenantId, "private-original", input.idGenerator),
  };
  let failedStep: string | undefined;
  for (const [name, run] of exerciseSteps(input, keys)) {
    try {
      await run();
    } catch {
      failedStep = name;
      break;
    }
  }
  const cleanedUp = await removeAll(input.tenant, input.clock, keys);
  return failedStep === undefined ? { passed: true, cleanedUp } : { passed: false, failedStep, cleanedUp };
}

// The settings binding comes from the API's own env module, so both read the same variable names.
export function readExerciseBindings(env: NodeJS.ProcessEnv) {
  return parseObjectBucketBindings({
    tenant: {
      endpoint: env["TENANT_OBJECTS_R2_ENDPOINT"],
      bucket: env["TENANT_OBJECTS_R2_BUCKET"],
      credentials: {
        accessKeyId: env["TENANT_OBJECTS_R2_ACCESS_KEY_ID"],
        secretAccessKey: env["TENANT_OBJECTS_R2_SECRET_ACCESS_KEY"],
      },
    },
    settings: loadSettingsBucketEnv(env),
  });
}

export function syntheticTenantId(nowMs: number, random: Uint8Array = randomBytes(10)): TenantId {
  const hex = nowMs.toString(16).padStart(12, "0") + Buffer.from(random).toString("hex");
  const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return tenantIdSchema.parse(
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${hex.slice(12, 15)}-${variant}${hex.slice(16, 19)}-${hex.slice(19, 31)}`,
  );
}

if (import.meta.main) {
  const tenantId = syntheticTenantId(Date.now());
  const report = await runPrivateObjectExercise({
    ...readExerciseBindings(process.env),
    tenantId,
    clock: Date.now,
    idGenerator: () => `exercise-${randomBytes(12).toString("base64url")}`,
  });
  process.stdout.write(`${JSON.stringify({ ...report, tenantId })}\n`);
  if (!report.passed || !report.cleanedUp) process.exitCode = 1;
}
