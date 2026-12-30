import { globSync, readFileSync } from "node:fs";

const labels = new Set(["needs-triage", "needs-info", "ready-for-agent", "ready-for-human", "done", "wontfix"]);

const count = (source: string, box: RegExp) => [...source.matchAll(box)].length;

/** Finds a ticket whose status disagrees with its boxes, so the status alone says what is left to do. */
export function ticketProblems(source: string) {
  const [, status = ""] = /^Status: (.+?)\r?$/mu.exec(source) ?? [];
  if (!labels.has(status)) return [`Use a Status from the triage labels in AGENTS.md, not "${status}".`];
  const open = count(source, /^- \[ \]/gmu);
  if (status === "done" && open > 0) return [`The ticket is done but has ${open} open boxes.`];
  if (status === "ready-for-agent" && open === 0 && count(source, /^- \[x\]/gimu) > 0) {
    return ["Every box is ticked. Set the status to done, or add a box for the work that is left."];
  }
  return [];
}

export function checkTickets(cwd = process.cwd(), write = (line: string) => process.stderr.write(line)) {
  const files = globSync(".scratch/phase-*/issues/*.md", { cwd }).sort();
  const problems = files.flatMap((file) =>
    ticketProblems(readFileSync(`${cwd}/${file}`, "utf8")).map(
      (problem) => `${file.replaceAll("\\", "/")}:1: T1 error: ${problem}\n`,
    ),
  );
  for (const problem of problems) write(problem);
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = checkTickets();
