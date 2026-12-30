import { readFileSync } from "node:fs";

const heredoc = /<<-?\s*(["']?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\n|$)/gu;
const quoted = /'[^']*'|"(?:[^"\\]|\\.)*"/gu;
const separator = /&&|\|\||[;|&\n(){}]/u;
const assignment = /^(?:(?:export|env)\s+)?\w+=\S*\s*/u;
const disabledHusky = /^(?:(?:export|env)\s+)?(?:\w+=\S*\s+)*HUSKY=0(?:\s|$)|^\$env:HUSKY\s*=\s*0(?:\s|$)/iu;
const gitCommand = /^(?:rtk\s+(?:proxy\s+)?)?git\s/u;
const skippedHooks = /\s--no-verify(?:\s|$)|\s-c\s+core\.hooksPath=/iu;
// In `git commit`, `-n` means `--no-verify`. It can sit in a group such as `-anm`.
const shortNoVerify = /\scommit\s(?:.*\s)?-[aeipqsvz]*n/u;

/** Drops quoted text with spaces, so a commit message may mention the flags. */
function withoutProse(command: string) {
  return command
    .replace(heredoc, " ")
    .replace(quoted, (text) => (/\s/u.test(text) ? " TEXT " : text.slice(1, -1)));
}

function withoutAssignments(part: string) {
  let rest = part;
  while (assignment.test(rest)) rest = rest.replace(assignment, "");
  return rest;
}

export function bypassesHooks(command: string) {
  return withoutProse(command)
    .split(separator)
    .map((part) => part.trim())
    .some((part) => {
      if (disabledHusky.test(part)) return true;
      const call = withoutAssignments(part);
      return gitCommand.test(call) && (skippedHooks.test(call) || shortNoVerify.test(call));
    });
}

export function commandOf(input: string) {
  const call: unknown = JSON.parse(input);
  if (typeof call !== "object" || call === null || !("tool_input" in call)) return "";
  const { tool_input: tool } = call;
  if (typeof tool !== "object" || tool === null || !("command" in tool)) return "";
  return typeof tool.command === "string" ? tool.command : "";
}

if (import.meta.main && bypassesHooks(commandOf(readFileSync(0, "utf8")))) {
  process.stderr.write(
    "This command skips the Git hooks. Run it with the hooks on and fix what they report. " +
      "If the hooks themselves are broken, tell the user and let them decide.\n",
  );
  process.exitCode = 2;
}
