import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { bypassesHooks, commandOf } from "./hook-bypass.ts";

test.each([
  "HUSKY=0 git push",
  "cd app && HUSKY='0' git commit -m 'fix: x'",
  "export HUSKY=0",
  "CI=1 HUSKY=0 pnpm install",
  "$env:HUSKY = 0; git push",
  "git commit --no-verify -m 'fix: x'",
  "git push origin stage --no-verify",
  "rtk git commit -n -m x",
  "git commit -anm x",
  "git -c core.hooksPath=/dev/null commit -m x",
  "(cd app; git push --no-verify)",
])("blocks %s", (command) => {
  expect(bypassesHooks(command)).toBe(true);
});

test.each([
  "git commit -m 'docs: explain why --no-verify is blocked'",
  "git commit -F - <<'EOF'\nfix: stop HUSKY=0\n\ngit push --no-verify\nEOF",
  "git commit -m naming",
  "git push -n",
  "git log -n 5",
  "git merge -n topic",
  "grep -rn HUSKY=0 tooling",
  "HUSKY=1 git push",
  "echo --no-verify",
])("allows %s", (command) => {
  expect(bypassesHooks(command)).toBe(false);
});

test("reads the command of a shell call and ignores other input", () => {
  expect(commandOf('{"tool_input":{"command":"git push"}}')).toBe("git push");
  expect(commandOf('{"tool_input":{"file_path":"a.ts"}}')).toBe("");
  expect(commandOf("null")).toBe("");
});

test("Claude Code runs the check before every shell command and gets exit code 2 with the reason", () => {
  const settings = readFileSync(new URL("../../.claude/settings.json", import.meta.url), "utf8");
  expect(JSON.parse(settings)).toEqual({
    hooks: {
      PreToolUse: [
        {
          matcher: "Bash|PowerShell",
          hooks: [
            { type: "command", command: 'node "$CLAUDE_PROJECT_DIR/tooling/policy/hook-bypass.ts"', timeout: 10 },
          ],
        },
      ],
    },
  });
  const script = fileURLToPath(new URL("hook-bypass.ts", import.meta.url));
  const run = (command: string) =>
    spawnSync(process.execPath, [script], {
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
      encoding: "utf8",
      timeout: 10_000,
    });
  expect(run("git status")).toMatchObject({ status: 0, stderr: "" });
  const blocked = run("HUSKY=0 git push");
  expect(blocked.status).toBe(2);
  expect(blocked.stderr).toContain("This command skips the Git hooks.");
}, 20_000);
