import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { settingsCredentials, startFakeR2Bucket } from "../../../tests/fakes/r2-bucket-server.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createFileCopyStorage, createR2CopyStorage, type PublicCopyStorage } from "./public-copy-storage.ts";

async function isolatedFolder() {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-storage-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

async function fakeSettingsBucket() {
  const { server, binding } = await startFakeR2Bucket("public-settings", settingsCredentials);
  onTestFinished(() => server.close());
  return { server, open: () => createR2CopyStorage({ binding, ...loadOutboundBudgets({}).r2 }) };
}

type Adapter = { open(): PublicCopyStorage; storedBodies(): Promise<string[]> };

const adapters: Record<string, () => Promise<Adapter>> = {
  file: async () => {
    const folder = await isolatedFolder();
    const path = join(folder, "copy.json");
    return {
      open: () => createFileCopyStorage(path),
      storedBodies: async () => {
        expect(await readdir(folder)).toEqual(["copy.json"]);
        return [await readFile(path, "utf8")];
      },
    };
  },
  r2: async () => {
    const bucket = await fakeSettingsBucket();
    return {
      open: bucket.open,
      storedBodies: async () => {
        expect(bucket.server.objectKeys("public-settings")).toEqual(["public-settings.json"]);
        return [(await bucket.open().get())?.body ?? ""];
      },
    };
  },
};

describe.each(Object.keys(adapters))("%s public copy storage", (name) => {
  const connect = adapters[name] ?? (() => Promise.reject(new Error(`No adapter ${name}`)));

  test("creates only when absent and replaces only the copy the writer last read", async () => {
    const adapter = await connect();
    const storage = adapter.open();
    expect(await storage.get()).toBeUndefined();
    expect(await storage.put("first", { ifNoneMatch: "*" })).toBe("written");
    expect(await storage.put("second", { ifNoneMatch: "*" })).toBe("precondition_failed");

    const first = await storage.get();
    expect(first?.body).toBe("first");
    expect(await storage.put("stale", { ifMatch: "0".repeat(64) })).toBe("precondition_failed");
    expect(await storage.put("second", { ifMatch: first?.etag ?? "" })).toBe("written");
    expect(await storage.put("lost", { ifMatch: first?.etag ?? "" })).toBe("precondition_failed");
    expect(await adapter.storedBodies()).toEqual(["second"]);
  });

  test("lets exactly one of several writers holding the same tag replace the copy", async () => {
    const adapter = await connect();
    await adapter.open().put("base", { ifNoneMatch: "*" });
    const base = await adapter.open().get();
    const outcomes = await Promise.all(
      ["a", "b", "c"].map((body) => adapter.open().put(body, { ifMatch: base?.etag ?? "" })),
    );
    expect(outcomes.filter((outcome) => outcome === "written")).toHaveLength(1);
    expect(["a", "b", "c"]).toContain((await adapter.storedBodies())[0]);
  });
});

// S3 answers 404 for If-Match on a deleted key and 409 for a concurrent conditional write.
test.each([404, 409])("an R2 replace refused with %i reports a failed precondition", async (status) => {
  const bucket = await fakeSettingsBucket();
  const storage = bucket.open();
  await storage.put("first", { ifNoneMatch: "*" });
  const first = await storage.get();
  bucket.server.failNext("PUT", status);
  expect(await storage.put("second", { ifMatch: first?.etag ?? "" })).toBe("precondition_failed");
  expect((await storage.get())?.body).toBe("first");
});

test("an R2 provider failure surfaces as a typed error without the signed URL", async () => {
  const bucket = await fakeSettingsBucket();
  bucket.server.failNext("GET", 503);
  const failure: unknown = await bucket
    .open()
    .get()
    .catch((error: unknown) => error);
  expect(failure).toMatchObject({ _tag: "UpstreamFailure", status: 503 });
  expect(JSON.stringify(failure)).not.toContain("X-Amz-Signature");
});
