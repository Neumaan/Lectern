import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { createFileCopyStorage } from "./public-copy-storage.ts";

async function isolatedFolder() {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-storage-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test("creates only when absent and replaces only the copy the writer last read", async () => {
  const folder = await isolatedFolder();
  const storage = createFileCopyStorage(join(folder, "copy.json"));
  expect(await storage.get()).toBeUndefined();
  expect(await storage.put("first", { ifNoneMatch: "*" })).toBe("written");
  expect(await storage.put("second", { ifNoneMatch: "*" })).toBe("precondition_failed");

  const first = await storage.get();
  expect(first?.body).toBe("first");
  expect(await storage.put("stale", { ifMatch: "0".repeat(64) })).toBe("precondition_failed");
  expect(await storage.put("second", { ifMatch: first?.etag ?? "" })).toBe("written");
  expect(await storage.put("lost", { ifMatch: first?.etag ?? "" })).toBe("precondition_failed");
  expect(await readFile(join(folder, "copy.json"), "utf8")).toBe("second");
  expect(await readdir(folder)).toEqual(["copy.json"]);
});

test("lets exactly one of several writers holding the same tag replace the copy", async () => {
  const folder = await isolatedFolder();
  const path = join(folder, "copy.json");
  await createFileCopyStorage(path).put("base", { ifNoneMatch: "*" });
  const base = await createFileCopyStorage(path).get();
  const outcomes = await Promise.all(
    ["a", "b", "c"].map((body) => createFileCopyStorage(path).put(body, { ifMatch: base?.etag ?? "" })),
  );
  expect(outcomes.filter((outcome) => outcome === "written")).toHaveLength(1);
  expect(["a", "b", "c"]).toContain(await readFile(path, "utf8"));
});
