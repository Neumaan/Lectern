import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { inject, test } from "vitest";
import { rejectMain, targetsMain } from "./push-policy.ts";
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
