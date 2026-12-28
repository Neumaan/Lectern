import { randomBytes } from "node:crypto";
import { parseOutboundEnv } from "@acme/config";
import { narrowBudget, safeFetch, type HttpBudget } from "@acme/http";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import {
  allocateObjectKey,
  createR2ObjectStore,
  parseObjectBucketBindings,
  type ObjectBucketBinding,
  type ObjectKey,
} from "@acme/storage";
import { loadSettingsBucketEnv } from "../../apps/api/src/env.ts";

// Every exercise request has the R2 deadline and no retry, so a full run makes at most this many calls.
export const MAX_EXERCISE_REQUESTS = 15;
const lifetimeMs = 60_000;

/** The R2 budget of this environment within the process HTTP budget, held to one attempt per request. */
export function readExerciseBudget(env: NodeJS.ProcessEnv): HttpBudget {
  const { http, providers } = parseOutboundEnv(env, ["r2"]);
  return narrowBudget(http, { ...providers.r2, maxAttempts: 1 });
}

export type ExerciseInput = {
  tenant: ObjectBucketBinding;
  settings: ObjectBucketBinding;
  budget: HttpBudget;
  tenantId: TenantId;
  clock: () => number;
  idGenerator: () => string;
};

export type ExerciseReport = { passed: boolean; failedStep?: string; cleanedUp: boolean };

class StepFailure extends Error {}

async function expectStatus(budget: HttpBudget, url: string, expected: readonly number[]): Promise<void> {
  const result = await safeFetch(url, { ...budget, raw: true });
  const status = result.isOk()
    ? result.value.status
    : result.error._tag === "UpstreamFailure"
      ? result.error.status
      : 0;
  if (!expected.includes(status ?? 0)) throw new StepFailure();
}

async function expectBytes(budget: HttpBudget, url: string, bytes: Uint8Array): Promise<void> {
  const result = await safeFetch(url, { ...budget, raw: true });
  if (!result.isOk() || Buffer.compare(result.value.bytes, bytes) !== 0) throw new StepFailure();
}

type SyntheticKeys = { original: ObjectKey; replacement: ObjectKey };
type Store = ReturnType<typeof createR2ObjectStore>;
const first = new TextEncoder().encode("synthetic object 1");
const second = new TextEncoder().encode("synthetic object 2");

async function writeSigned(budget: HttpBudget, store: Store, key: ObjectKey, bytes: Uint8Array): Promise<void> {
  const url = (await store.signWrite(key, lifetimeMs)).url;
  const result = await safeFetch(url, { ...budget, method: "PUT", body: new Uint8Array(bytes), raw: true });
  if (!result.isOk()) throw new StepFailure();
}

const signedRead = async (store: Store, key: ObjectKey) => (await store.signRead(key, lifetimeMs)).url;
const storeBudget = (budget: HttpBudget) => ({ deadlineMs: budget.deadlineMs, maxAttempts: 1, http: budget });

function denialSteps(input: ExerciseInput, key: ObjectKey) {
  const crossed = createR2ObjectStore({
    ...storeBudget(input.budget),
    binding: { ...input.tenant, credentials: input.settings.credentials },
    clock: input.clock,
  });
  const backdated = createR2ObjectStore({
    ...storeBudget(input.budget),
    binding: input.tenant,
    clock: () => input.clock() - 2 * lifetimeMs,
  });
  return [
    [
      "unsigned-denied",
      () => expectStatus(input.budget, `${input.tenant.endpoint}/${input.tenant.bucket}/${key}`, [400, 401, 403]),
    ],
    [
      "settings-credentials-denied",
      async () => expectStatus(input.budget, await signedRead(crossed, key), [401, 403]),
    ],
    ["expired-denied", async () => expectStatus(input.budget, await signedRead(backdated, key), [403])],
  ] as const;
}

function exerciseSteps(input: ExerciseInput, keys: SyntheticKeys) {
  const store = createR2ObjectStore({ ...storeBudget(input.budget), binding: input.tenant, clock: input.clock });
  const replace = async () => {
    await writeSigned(input.budget, store, keys.replacement, second);
    await store.delete(keys.original);
    await expectStatus(input.budget, await signedRead(store, keys.original), [404]);
    await expectBytes(input.budget, await signedRead(store, keys.replacement), second);
  };
  const remove = async () => {
    await store.delete(keys.replacement);
    if ((await store.head(keys.replacement)) !== undefined) throw new StepFailure();
  };
  return [
    ["write", () => writeSigned(input.budget, store, keys.original, first)],
    ["readback", async () => expectBytes(input.budget, await signedRead(store, keys.original), first)],
    ...denialSteps(input, keys.original),
    ["replacement", replace],
    ["deletion", remove],
  ] as const;
}

async function removeAll(input: ExerciseInput, keys: SyntheticKeys): Promise<boolean> {
  const store = createR2ObjectStore({ ...storeBudget(input.budget), binding: input.tenant, clock: input.clock });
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
  const cleanedUp = await removeAll(input, keys);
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

/** One exercise against the buckets the environment names. Prints the report and returns the exit code. */
export async function runExerciseCommand(env: NodeJS.ProcessEnv, clock: () => number = Date.now): Promise<number> {
  const tenantId = syntheticTenantId(clock());
  const report = await runPrivateObjectExercise({
    ...readExerciseBindings(env),
    budget: readExerciseBudget(env),
    tenantId,
    clock,
    idGenerator: () => `exercise-${randomBytes(12).toString("base64url")}`,
  });
  process.stdout.write(`${JSON.stringify({ ...report, tenantId })}\n`);
  return report.passed && report.cleanedUp ? 0 : 1;
}

if (import.meta.main) process.exitCode = await runExerciseCommand(process.env);
