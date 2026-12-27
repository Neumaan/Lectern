import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fc from "fast-check";
import { expect, inject, test, vi } from "vitest";
import { rejectMain, reportMain, targetsMain } from "./push-policy.ts";
import { fileURLToPath } from "node:url";

const command = fileURLToPath(new URL("./push-policy.ts", import.meta.url));
const revision = "1".repeat(40);
const zero = "0".repeat(40);

declare module "vitest" {
  export interface ProvidedContext {
    activeMutant?: string;
  }
}

function checkPush(input: string) {
  return spawnSync(process.execPath, [command], {
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      __STRYKER_ACTIVE_MUTANT__: inject("activeMutant") ?? process.env["__STRYKER_ACTIVE_MUTANT__"],
    },
  });
}

test("accepts stage and work branches", () => {
  assert.equal(targetsMain(`refs/heads/stage ${revision} refs/heads/stage ${zero}\n`), false);
  assert.equal(rejectMain("", assert.fail), 0);
  const result = checkPush(
    `refs/heads/stage ${revision} refs/heads/stage ${zero}\nrefs/heads/topic ${revision} refs/heads/topic ${zero}\n`,
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
});

test("blocks any push that targets main, including an aliased push or deletion", () => {
  const pushes = [
    `refs/heads/main ${revision} refs/heads/main ${zero}\n`,
    `refs/heads/stage ${revision} refs/heads/main ${revision}\n`,
    `(delete) ${zero} refs/heads/main ${revision}\n`,
    `refs/heads/stage ${revision} refs/heads/stage ${zero}\nrefs/heads/topic ${revision} refs/heads/main ${revision}\n`,
  ];
  for (const input of pushes) {
    assert.equal(targetsMain(input), true);
    assert.equal(
      rejectMain(input, (message) => assert.match(message, /Open a pull request from stage to main/)),
      1,
    );
    const result = checkPush(input);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Open a pull request from stage to main/);
  }
});

test("the executable report writes the main-branch refusal to stderr", () => {
  const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    assert.equal(reportMain(`refs/heads/stage ${revision} refs/heads/stage ${zero}\n`), 0);
    assert.equal(write.mock.calls.length, 0);
    assert.equal(reportMain(`refs/heads/main ${revision} refs/heads/main ${zero}\n`), 1);
    assert.equal(write.mock.calls.length, 1);
    assert.match(String(write.mock.calls[0]?.[0]), /Direct pushes to main are blocked/u);
  } finally {
    write.mockRestore();
  }
});

test("only the destination main ref blocks generated batches of Git ref updates", async () => {
  const ref = fc.constantFrom("refs/heads/main", "refs/heads/stage", "refs/heads/main-notes", "refs/tags/main");
  const update = fc.record({ source: fc.oneof(ref, fc.constant("(delete)")), destination: ref });
  const property = fc.property(fc.array(update, { maxLength: 12 }), (updates) => {
    const input = updates
      .map(({ source, destination }) => `${source} ${revision} ${destination} ${zero}\n`)
      .join("");
    return targetsMain(input) === updates.some(({ destination }) => destination === "refs/heads/main");
  });
  await expect(fc.assert(property, { seed: 20261218 })).resolves.toBeUndefined();
});

test("handles CRLF line endings and stray whitespace identically to LF input", () => {
  const allowed = [
    "\r\n",
    `refs/heads/stage ${revision} refs/heads/stage ${zero}\r\nrefs/heads/topic ${revision} refs/heads/topic ${zero}\r\n`,
    `  refs/heads/stage\t${revision}\trefs/heads/stage\t${zero}  \r\n`,
  ];
  for (const input of allowed) {
    assert.equal(targetsMain(input), false);
    const result = checkPush(input);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
  }

  const blocked = [
    `refs/heads/main ${revision} refs/heads/main ${zero}\r\n`,
    `refs/heads/stage ${revision} refs/heads/main\r\n`,
    `  refs/heads/stage\t${revision}\trefs/heads/main\t${zero}  \r\n`,
    `refs/heads/stage ${revision} refs/heads/stage ${zero}\r\nrefs/heads/topic ${revision} refs/heads/main ${revision}\r\n`,
  ];
  for (const input of blocked) {
    assert.equal(targetsMain(input), true);
    const result = checkPush(input);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Open a pull request from stage to main/);
  }
});
