import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "vitest";

test("the promotion job accepts only this repository's stage branch for main", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/complexity.yml", import.meta.url), "utf8");
  const step = /^      - name: Verify promotion origin\n((?:        .*\n)+)/mu.exec(workflow)?.[1] ?? "";
  assert.match(step, /if: github\.base_ref == 'main'/u);
  assert.match(step, /HEAD_REF: \$\{\{ github\.head_ref \}\}/u);
  assert.match(step, /HEAD_REPOSITORY: \$\{\{ github\.event\.pull_request\.head\.repo\.full_name \}\}/u);
  assert.match(step, /BASE_REPOSITORY: \$\{\{ github\.repository \}\}/u);
  const script = /        run: \|\n([\s\S]+)/u.exec(step)?.[1] ?? "";
  const verify = (head: string, repository: string) =>
    spawnSync("git", ["-c", `alias.verify-promotion=!${script.trim()}`, "verify-promotion"], {
      env: { ...process.env, HEAD_REF: head, HEAD_REPOSITORY: repository, BASE_REPOSITORY: "owner/slides" },
      encoding: "utf8",
      timeout: 10_000,
    });
  assert.equal(verify("stage", "owner/slides").status, 0);
  const feature = verify("feature", "owner/slides");
  assert.equal(feature.status, 1);
  const fork = verify("stage", "fork/slides");
  assert.equal(fork.status, 1);
  assert.match(fork.stdout, /Open a pull request/u);
});
